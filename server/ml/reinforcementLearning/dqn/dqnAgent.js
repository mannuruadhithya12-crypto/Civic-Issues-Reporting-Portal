const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const tf = require('@tensorflow/tfjs');
const DQN_CONFIG = require('./dqnConfig');
const ReplayBuffer = require('./replayBuffer');
const { createQNetwork, copyWeights } = require('./qNetwork');
const { selectAction, applyMaskToBatch } = require('./actionSelector');

function computeBufferSha256(buf) {
    return crypto.createHash('sha256').update(buf).digest('hex');
}

async function saveLayersModelToFs(model, dirPath) {
    fs.mkdirSync(dirPath, { recursive: true });
    let capturedArtifacts = null;
    await model.save(tf.io.withSaveHandler(async (artifacts) => {
        capturedArtifacts = artifacts;
        return { modelArtifactsInfo: { dateSaved: new Date(), modelTopologyType: 'JSON' } };
    }));
    const weightDataBuf = Buffer.from(capturedArtifacts.weightData || new ArrayBuffer(0));
    const weightsFile = 'weights.bin';
    fs.writeFileSync(path.join(dirPath, weightsFile), weightDataBuf);

    const modelJson = {
        format: 'layers-model',
        generatedBy: 'CivicConnect-TFJS-NodeFS-v1',
        modelTopology: capturedArtifacts.modelTopology,
        weightsManifest: [{
            paths: [weightsFile],
            weights: capturedArtifacts.weightSpecs || []
        }]
    };
    const modelJsonStr = JSON.stringify(modelJson, null, 2);
    fs.writeFileSync(path.join(dirPath, 'model.json'), modelJsonStr, 'utf8');

    const checksumPayload = JSON.stringify({
        modelJsonSha256: computeBufferSha256(Buffer.from(modelJsonStr, 'utf8')),
        weightsSha256: computeBufferSha256(weightDataBuf)
    }, null, 2);
    fs.writeFileSync(path.join(dirPath, 'checkpoint.sha256'), checksumPayload, 'utf8');
    return { modelJsonSha256: computeBufferSha256(Buffer.from(modelJsonStr, 'utf8')), weightsSha256: computeBufferSha256(weightDataBuf) };
}

async function loadLayersModelFromFs(dirPath) {
    const jsonPath = path.join(dirPath, 'model.json');
    const weightsPath = path.join(dirPath, 'weights.bin');
    const shaPath = path.join(dirPath, 'checkpoint.sha256');
    if (!fs.existsSync(jsonPath) || !fs.existsSync(weightsPath)) {
        throw new Error(`CHECKPOINT_MISSING: Missing model artifacts in ${dirPath}`);
    }
    const jsonBuf = fs.readFileSync(jsonPath);
    const weightsBuf = fs.readFileSync(weightsPath);

    if (fs.existsSync(shaPath)) {
        const expected = JSON.parse(fs.readFileSync(shaPath, 'utf8'));
        if (expected.modelJsonSha256 !== computeBufferSha256(jsonBuf) ||
            expected.weightsSha256 !== computeBufferSha256(weightsBuf)) {
            throw new Error(`CHECKPOINT_CORRUPTED: SHA-256 checksum mismatch in ${dirPath}`);
        }
    }

    const parsed = JSON.parse(jsonBuf.toString('utf8'));
    const weightSpecs = parsed.weightsManifest?.[0]?.weights || [];
    const ab = weightsBuf.buffer.slice(weightsBuf.byteOffset, weightsBuf.byteOffset + weightsBuf.byteLength);
    return tf.loadLayersModel(tf.io.fromMemory({
        modelTopology: parsed.modelTopology,
        weightSpecs,
        weightData: ab
    }));
}

class DQNAgent {
    constructor(stateDim, actionDim) {
        this.stateDim = stateDim;
        this.actionDim = actionDim;
        
        this.onlineNetwork = createQNetwork(stateDim, actionDim);
        this.targetNetwork = createQNetwork(stateDim, actionDim);
        
        // Initialize target network with same weights
        copyWeights(this.onlineNetwork, this.targetNetwork);
        
        this.optimizer = tf.train.adam(DQN_CONFIG.LEARNING_RATE);
        this.replayBuffer = new ReplayBuffer(DQN_CONFIG.REPLAY_BUFFER_SIZE);
        
        this.epsilon = DQN_CONFIG.INITIAL_EPSILON;
        this.steps = 0;
    }
    
    act(state, actionMask, isTraining = true) {
        const currentEpsilon = isTraining ? this.epsilon : 0;
        
        return tf.tidy(() => {
            const stateTensor = tf.tensor2d([state], [1, this.stateDim]);
            const qValues = this.onlineNetwork.predict(stateTensor).squeeze();
            return selectAction(qValues, actionMask, currentEpsilon);
        });
    }
    
    storeExperience(state, action, reward, nextState, done, actionMask, nextActionMask, metadata) {
        this.replayBuffer.add({
            state, action, reward, nextState, done, actionMask, nextActionMask, metadata
        });
    }
    
    decayEpsilon() {
        this.epsilon = Math.max(DQN_CONFIG.MIN_EPSILON, this.epsilon * DQN_CONFIG.EPSILON_DECAY);
    }
    
    async trainStep() {
        if (this.replayBuffer.size() < DQN_CONFIG.MIN_REPLAY_SIZE) {
            return null; // Not enough data
        }
        
        const batch = this.replayBuffer.sample(DQN_CONFIG.BATCH_SIZE);
        
        const states = batch.map(e => e.state);
        const actions = batch.map(e => e.action);
        const rewards = batch.map(e => e.reward);
        const nextStates = batch.map(e => e.nextState);
        const dones = batch.map(e => (e.done ? 1 : 0));
        const nextActionMasks = batch.map(e => e.nextActionMask);
        
        const lossValue = tf.tidy(() => {
            const stateTensor = tf.tensor2d(states, [DQN_CONFIG.BATCH_SIZE, this.stateDim]);
            const actionTensor = tf.tensor1d(actions, 'int32');
            const rewardTensor = tf.tensor1d(rewards);
            const nextStateTensor = tf.tensor2d(nextStates, [DQN_CONFIG.BATCH_SIZE, this.stateDim]);
            const doneTensor = tf.tensor1d(dones);
            const nextMaskTensor = tf.tensor2d(nextActionMasks, [DQN_CONFIG.BATCH_SIZE, this.actionDim]);
            
            // Get target Q-values for next states
            const nextQValues = this.targetNetwork.predict(nextStateTensor);
            
            // Apply mask to prevent selecting invalid actions in the target network
            const maskedNextQValues = applyMaskToBatch(nextQValues, nextMaskTensor);
            const bestNextQValues = maskedNextQValues.max(1);
            
            // Bellman update: reward + (1 - done) * gamma * max(Q(s', a'))
            const targetQValues = rewardTensor.add(
                tf.scalar(1).sub(doneTensor).mul(tf.scalar(DQN_CONFIG.GAMMA)).mul(bestNextQValues)
            );
            
            // Compute loss
            const lossFunction = () => {
                const qValues = this.onlineNetwork.predict(stateTensor);
                // Get the Q-values for the actions that were actually taken
                const actionMaskOneHot = tf.oneHot(actionTensor, this.actionDim);
                const predictedQValues = qValues.mul(actionMaskOneHot).sum(1);
                
                // Huber loss is more stable for DQN
                return tf.losses.huberLoss(targetQValues, predictedQValues);
            };
            
            const loss = this.optimizer.minimize(lossFunction, true, this.onlineNetwork.getWeights());
            return loss.dataSync()[0];
        });
        
        this.steps++;
        if (this.steps % DQN_CONFIG.TARGET_UPDATE_FREQUENCY === 0) {
            await copyWeights(this.onlineNetwork, this.targetNetwork);
        }
        
        return lossValue;
    }
    
    async save(modelPath) {
        return saveLayersModelToFs(this.onlineNetwork, modelPath);
    }
    
    async load(modelPath) {
        this.onlineNetwork = await loadLayersModelFromFs(modelPath);
        await copyWeights(this.onlineNetwork, this.targetNetwork);
    }
}

DQNAgent.saveLayersModelToFs = saveLayersModelToFs;
DQNAgent.loadLayersModelFromFs = loadLayersModelFromFs;

module.exports = DQNAgent;
