const fs = require('fs');
const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');
require('dotenv').config();

const localCachedBinary = path.join(__dirname, 'node_modules', '.cache', 'mongodb-memory-server', 'mongod-x64-win32-8.2.6.exe');
if (fs.existsSync(localCachedBinary) && !process.env.MONGOMS_SYSTEM_BINARY) {
  process.env.MONGOMS_SYSTEM_BINARY = localCachedBinary;
}

async function testEndpoints() {
  let memServer = null;
  let httpServer = null;
  try {
    let baseApiUrl = 'http://localhost:5000/api';
    if (process.env.USE_ATLAS_URI === 'true' && process.env.MONGO_URI) {
      await mongoose.connect(process.env.MONGO_URI);
    } else {
      memServer = await MongoMemoryServer.create();
      await mongoose.connect(memServer.getUri());
      const app = express();
      app.use(express.json());
      app.use('/api/decision-support', require('./routes/decisionSupport'));
      await new Promise((resolve) => {
        httpServer = app.listen(0, '127.0.0.1', resolve);
      });
      baseApiUrl = `http://127.0.0.1:${httpServer.address().port}/api`;
    }

    const User = require('./models/User');
    const Issue = require('./models/Issue');
    
    let admin = await User.findOne({ role: 'admin' });
    if (!admin) {
      console.log('No admin found, creating isolated test admin...');
      admin = new User({ username: 'testadmin', name: 'Test Admin', email: 'admin@test.com', password: 'password', role: 'admin' });
      await admin.save();
    }

    if ((await Issue.countDocuments()) === 0) {
      await Issue.create([
        {
          title: 'Decision Support Test Pothole',
          description: 'Major road surface break in Bengaluru ward 112',
          location: 'MG Road, Bengaluru',
          department: 'Roads',
          category: 'Potholes',
          priority: 'high',
          priorityScore: 82,
          status: 'reported',
          coordinates: { type: 'Point', coordinates: [77.5946, 12.9716] },
          createdBy: admin._id
        },
        {
          title: 'Decision Support Test Leak',
          description: 'Pipeline leakage fixture',
          location: 'Indiranagar, Bengaluru',
          department: 'Water',
          category: 'Water',
          priority: 'normal',
          priorityScore: 55,
          status: 'reported',
          coordinates: { type: 'Point', coordinates: [77.6408, 12.9784] },
          createdBy: admin._id
        }
      ]);
    }

    const token = jwt.sign({ id: admin._id, role: admin.role }, process.env.JWT_SECRET || 'test_secret_key', { expiresIn: '1h' });
    
    const fetchApi = async (routePath, method = 'GET', body = null) => {
      const options = {
        method,
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      };
      if (body) options.body = JSON.stringify(body);
      const res = await fetch(`${baseApiUrl}${routePath}`, options);
      if (!res.ok) {
        const errorData = await res.text();
        throw new Error(`API Error ${res.status}: ${errorData}`);
      }
      return { status: res.status, data: await res.json() };
    };

    console.log('\n--- 1. Testing GET /decision-support/priorities ---');
    const prioritiesRes = await fetchApi('/decision-support/priorities');
    console.log(`Status: ${prioritiesRes.status}`);
    console.log(`Data count: ${prioritiesRes.data.length}`);
    if (prioritiesRes.data.length > 0) {
      console.log(`Top priority: ${prioritiesRes.data[0].title} (Score: ${prioritiesRes.data[0].priorityScore})`);
    }

    console.log('\n--- 2. Testing GET /decision-support/sla-risk ---');
    const slaRes = await fetchApi('/decision-support/sla-risk');
    console.log(`Status: ${slaRes.status}`);
    console.log(`Data:`, slaRes.data);

    console.log('\n--- 3. Testing GET /decision-support/workload ---');
    const workloadRes = await fetchApi('/decision-support/workload');
    console.log(`Status: ${workloadRes.status}`);
    console.log(`Departments found: ${workloadRes.data.length}`);

    console.log('\n--- 4. Testing GET /decision-support/recommendations ---');
    const recsRes = await fetchApi('/decision-support/recommendations');
    console.log(`Status: ${recsRes.status}`);
    console.log(`Recommendations count: ${recsRes.data.length}`);

    console.log('\n--- 5. Testing POST /decision-support/simulate ---');
    const simRes = await fetchApi('/decision-support/simulate', 'POST', {
      department: 'Infrastructure',
      additionalWorkers: 2,
      capacityPerWorkerPerDay: 5
    });
    console.log(`Status: ${simRes.status}`);
    console.log(`Simulation result:`, simRes.data.scenario);

    // Get an issue for explanation
    if (prioritiesRes.data.length > 0) {
      console.log('\n--- 6. Testing POST /decision-support/explain ---');
      const explainRes = await fetchApi('/decision-support/explain', 'POST', {
        contextData: prioritiesRes.data[0]
      });
      console.log(`Status: ${explainRes.status}`);
      console.log(`Explanation length: ${explainRes.data.explanation.length} chars`);
      console.log(`Snippet: ${explainRes.data.explanation.substring(0, 100)}...`);
    } else {
       console.log('\n--- 6. Skipping Explain test (no issues) ---');
    }

    console.log('\n✅ All tests passed successfully!');
    if (httpServer) httpServer.close();
    await mongoose.disconnect();
    if (memServer) await memServer.stop();
    process.exit(0);
  } catch (err) {
    console.error('Test failed:', err.message);
    if (httpServer) httpServer.close();
    await mongoose.disconnect().catch(() => {});
    if (memServer) await memServer.stop().catch(() => {});
    process.exit(1);
  }
}

testEndpoints();
