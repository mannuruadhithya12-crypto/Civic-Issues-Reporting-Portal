function evaluateModel(y_true, y_pred) {
    let tp = 0;
    let tn = 0;
    let fp = 0;
    let fn = 0;

    for (let i = 0; i < y_true.length; i++) {
        if (y_true[i] === 1 && y_pred[i] === 1) tp++;
        else if (y_true[i] === 0 && y_pred[i] === 0) tn++;
        else if (y_true[i] === 0 && y_pred[i] === 1) fp++;
        else if (y_true[i] === 1 && y_pred[i] === 0) fn++;
    }

    const positiveSupport = tp + fn;
    const negativeSupport = tn + fp;
    const accuracy = y_true.length > 0 ? (tp + tn) / y_true.length : 0;
    const precision = (tp + fp) > 0 ? tp / (tp + fp) : (positiveSupport === 0 ? null : 0);
    const recall = positiveSupport > 0 ? tp / positiveSupport : null;
    const specificity = negativeSupport > 0 ? tn / negativeSupport : null;
    const f1 = (precision !== null && recall !== null && (precision + recall) > 0)
        ? 2 * (precision * recall) / (precision + recall)
        : (positiveSupport === 0 ? null : 0);
    const balancedAccuracy = (recall !== null && specificity !== null)
        ? (recall + specificity) / 2
        : null;

    return {
        accuracy: Number(accuracy.toFixed(4)),
        precision: precision !== null ? Number(precision.toFixed(4)) : null,
        recall: recall !== null ? Number(recall.toFixed(4)) : null,
        f1: f1 !== null ? Number(f1.toFixed(4)) : null,
        specificity: specificity !== null ? Number(specificity.toFixed(4)) : null,
        balancedAccuracy: balancedAccuracy !== null ? Number(balancedAccuracy.toFixed(4)) : null,
        positiveSupport,
        negativeSupport,
        confusionMatrix: { tp, tn, fp, fn }
    };
}

module.exports = { evaluateModel };
