# Official Documentation References

1. **Google Gemini API Documentation** — Google LLC  
   URL: https://ai.google.dev/gemini-api/docs  
   Purpose: Structured generation, prompt safety, token limits, and model capabilities (`gemini-2.5-flash`).  
   Relevant Modules: `server/config/geminiConfig.js`, `server/services/gemini/*`

2. **Google GenAI JavaScript/TypeScript SDK (`@google/genai` v2.32.0)** — Google LLC  
   URL: https://googleapis.github.io/js-genai/  
   Purpose: Server-side SDK client initialization, request execution, and response metadata inspection.  
   Relevant Modules: `server/services/gemini/geminiClient.js`

3. **MongoDB & Mongoose ODM (`mongoose` v9.0.0)** — MongoDB Inc. / Automattic  
   URL: https://mongoosejs.com/docs/guide.html  
   Purpose: Schema modeling across 27 collections, `2dsphere` geospatial indexing, and validation.  
   Relevant Modules: `server/models/*`, `server/index.js`

4. **React.js (`react` v19.2.0) & React Router (`react-router-dom` v7.9.6)** — Meta / Remix Software  
   URL: https://react.dev/reference/react  
   Purpose: Role-isolated SPA views (`CitizenLayout`, `WorkerLayout`, `AdminLayout`) and client routing.  
   Relevant Modules: `client/src/App.js`, `client/src/layouts/*`, `client/src/pages/*`

5. **Express.js (`express` v5.1.0)** — OpenJS Foundation  
   URL: https://expressjs.com/en/5x/api.html  
   Purpose: REST endpoints, RBAC auth middleware, and Multer static/multipart handling.  
   Relevant Modules: `server/index.js`, `server/routes/*`

6. **Leaflet (`leaflet` v1.9.4) & React-Leaflet (`react-leaflet` v5.0.0)** — Open Source  
   URL: https://leafletjs.com/reference.html  
   Purpose: GIS tile rendering, marker clustering, fitBounds, and interactive issue/hotspot visualization.  
   Relevant Modules: `CommandCenter.js`, `LiveMapCenter.js`, `LiveOperationsCenter.js`, `WorkerDashboard.js`, `WorkerMap.js`, `CivicMap.js`

7. **OpenStreetMap & Nominatim Usage Policy** — OpenStreetMap Foundation  
   URL: https://operations.osmfoundation.org/policies/nominatim/  
   Purpose: Basemap tiles (`tile.openstreetmap.org`) and compliant 1 req/sec throttled reverse geocoding (`node-geocoder` v4.4.1).  
   Relevant Modules: `server/services/locationService.js`

8. **Chart.js (`chart.js` v4.5.1)** — Chart.js Contributors  
   URL: https://www.chartjs.org/docs/latest/  
   Purpose: Operational bar, line, and doughnut visualizations in Admin analytics & reports.  
   Relevant Modules: `CommandCenter.js`, `IntelligenceCenter.js`, `ReportsCenter.js`

9. **TensorFlow.js (`@tensorflow/tfjs` v4.22.0)** — Google Brain / Open Source  
   URL: https://js.tensorflow.org/api/latest/  
   Purpose: DQN neural network architecture and gated reinforcement learning training pipeline.  
   Relevant Modules: `server/ml/reinforcementLearning/dqn/*`, `server/services/dqnTrainingService.js`

10. **ml-random-forest (`^2.1.0`) & ml-matrix (`^6.15.0`)** — mljs Contributors  
    URL: https://github.com/mljs/random-forest  
    Purpose: 15-feature Random Forest spatial risk classifier (`250m` grid cells, 7-day prediction horizon).  
    Relevant Modules: `server/ml/train.js`, `server/ml/evaluate.js`, `server/services/predictionService.js`

11. **JSON Web Tokens (`jsonwebtoken` v9.0.2) & bcryptjs (`^3.0.3`)** — Auth0 / Open Source  
    URL: https://jwt.io/introduction  
    Purpose: Signed stateless session tokens and salted password hashes.  
    Relevant Modules: `server/middleware/auth.js`, `server/routes/auth.js`

12. **Multer (`multer` v2.0.2)** — Expressjs Middleware  
    URL: https://github.com/expressjs/multer  
    Purpose: Validated photo evidence uploads (`<= 5 MB`, JPEG/PNG/WebP).  
    Relevant Modules: `server/routes/issues.js`, `server/routes/workers.js`, `server/routes/support.js`

13. **Open-Meteo API** — Open-Meteo  
    URL: https://open-meteo.com/en/docs  
    Purpose: Intended optional external weather integration (currently `UNAVAILABLE` because `node-fetch` is absent from `server/package.json`).  
    Relevant Modules: `server/services/weatherService.js`
