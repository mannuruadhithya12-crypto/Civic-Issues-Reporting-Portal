const express = require('express');
const router = express.Router();
const predictionController = require('../controllers/predictionController');
const { auth, admin } = require('../middleware/auth');

// All prediction routes are admin-only
router.use(auth, admin);

router.get('/overview', predictionController.getOverview);
router.get('/model-status', predictionController.getModelStatus);
router.get('/geographic', predictionController.getGeographicPredictions);
router.get('/categories', predictionController.getCategoryPredictions);
router.get('/registry', predictionController.getModelRegistry);
router.post('/registry/:modelId/deactivate', predictionController.deactivateRegistryModel);
router.post('/registry/:modelId/rollback', predictionController.rollbackRegistryModel);
router.get('/inference/health', predictionController.getInferenceHealth);
router.post('/validated-predict', predictionController.runValidatedPrediction);
router.post('/validated-explain', predictionController.explainValidatedPrediction);
router.get('/shadow-summary', predictionController.getShadowSummary);
router.post('/shadow-evaluate', predictionController.evaluateShadowOutcomes);
router.get('/diagnostics/traces', predictionController.getLifecycleTraces);
router.get('/provenance', predictionController.getDataProvenance);
router.post('/:predictionId/explain', require('../controllers/intelligenceController').explainPrediction);

// Retrain model
router.post('/train', predictionController.trainModel);

module.exports = router;
