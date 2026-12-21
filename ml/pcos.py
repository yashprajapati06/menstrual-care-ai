"""Train on Kerala and evaluate a frozen model on PCOS 2023 locally."""
import argparse
import hashlib
import json
from pathlib import Path

import joblib
import pandas as pd
import sklearn
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score, average_precision_score, brier_score_loss, confusion_matrix,
    f1_score, precision_score, recall_score, roc_auc_score,
)
from sklearn.model_selection import StratifiedKFold, cross_validate, train_test_split
from sklearn.pipeline import make_pipeline

ROOT = Path(__file__).resolve().parent
DATA = ROOT / 'data'
RESULTS = ROOT / 'results'
KERALA = DATA / 'kerala' / 'PCOS_data_without_infertility.xlsx'
SURVEY = DATA / 'pcos2023' / 'CLEAN- PCOS SURVEY SPREADSHEET.csv'
MODEL = RESULTS / 'kerala.joblib'
SEED = 42
FEATURES = {
    'irregular_periods': ('Cycle(R/I)', 'Are your periods regular ?'),
    'weight_gain': ('Weight gain(Y/N)', 'Have you gained weight recently?'),
    'excess_hair_growth': ('hair growth(Y/N)', 'Do you have excessive body/facial hair growth ?'),
    'skin_darkening': ('Skin darkening (Y/N)', 'Are you noticing skin darkening recently?'),
    'hair_loss': ('Hair loss(Y/N)', 'Do have hair loss/hair thinning/baldness ?'),
    'acne': ('Pimples(Y/N)', 'Do you have pimples/acne on your face/jawline ?'),
}


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load_data(kerala):
    path = KERALA if kerala else SURVEY
    sheet = pd.read_excel(path, sheet_name='Full_new') if kerala else pd.read_csv(path)
    sheet.columns = sheet.columns.str.strip()
    label = 'PCOS (Y/N)' if kerala else 'Have you been diagnosed with PCOS/PCOD?'
    y = pd.to_numeric(sheet[label], errors='coerce')
    if not y.isin([0, 1]).all() or y.nunique() != 2:
        raise ValueError('Expected only binary PCOS labels and both classes.')
    if kerala:
        ids = sheet['Patient File No.']
        if ids.isna().any() or ids.duplicated().any():
            raise ValueError('Check missing or repeated patient identifiers before splitting.')
    x = pd.DataFrame(index=sheet.index)
    for feature, columns in FEATURES.items():
        raw = pd.to_numeric(sheet[columns[0 if kerala else 1]], errors='coerce')
        if feature == 'irregular_periods':
            x[feature] = raw.map({2: 0, 4: 1} if kerala else {1: 0, 0: 1})
        else:
            x[feature] = raw.where(raw.isin([0, 1]))
    audit = {
        'sha256': sha256(path),
        'rows': len(sheet),
        'positive': int(y.sum()),
        'negative': int((y == 0).sum()),
        'missing_or_invalid_features': {name: int(count) for name, count in x.isna().sum().items()},
        'duplicate_source_rows': int(sheet.duplicated().sum()),
    }
    return x, y.astype(int), audit


def metrics(model, x, y):
    scores = model.predict_proba(x)[:, 1]
    predicted = scores >= 0.5
    tn, fp, fn, tp = (int(n) for n in confusion_matrix(y, predicted, labels=[0, 1]).ravel())
    return {
        'rows': len(y), 'positive': int(y.sum()), 'threshold': 0.5,
        'accuracy': accuracy_score(y, predicted),
        'recall': recall_score(y, predicted),
        'specificity': tn / (tn + fp),
        'precision': precision_score(y, predicted, zero_division=0),
        'f1': f1_score(y, predicted, zero_division=0),
        'roc_auc': roc_auc_score(y, scores),
        'average_precision': average_precision_score(y, scores),
        'brier_score': brier_score_loss(y, scores),
        'confusion_matrix': {'tn': tn, 'fp': fp, 'fn': fn, 'tp': tp},
    }


def write_report(name, data):
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / name).write_text(json.dumps(data, indent=2, allow_nan=False) + '\n', encoding='utf-8')


def train():
    x, y, audit = load_data(kerala=True)
    train_x, holdout_x, train_y, holdout_y = train_test_split(
        x, y, test_size=0.2, random_state=SEED, stratify=y,
    )
    candidates = {
        'majority_baseline': DummyClassifier(strategy='most_frequent'),
        'logistic_regression': LogisticRegression(random_state=SEED),
        'random_forest': RandomForestClassifier(
            n_estimators=300, min_samples_leaf=5, random_state=SEED,
        ),
    }
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=SEED)
    scores, pipelines = {}, {}
    for name, estimator in candidates.items():
        pipeline = make_pipeline(SimpleImputer(strategy='most_frequent'), estimator)
        folds = cross_validate(pipeline, train_x, train_y, cv=cv, scoring=['roc_auc', 'average_precision'])
        scores[name] = {metric: float(folds['test_' + metric].mean()) for metric in ('roc_auc', 'average_precision')}
        pipelines[name] = pipeline
    selected = max(('logistic_regression', 'random_forest'), key=lambda name: scores[name]['roc_auc'])
    model = pipelines[selected].fit(train_x, train_y)
    report = {
        'source': audit, 'features': list(FEATURES), 'seed': SEED,
        'training_rows': len(train_y), 'cross_validation': scores, 'selected': selected,
        'kerala_holdout': metrics(model, holdout_x, holdout_y),
        'scikit_learn': sklearn.__version__,
    }
    write_report('training.json', report)
    joblib.dump({'model': model, 'selected': selected, 'training_sha256': audit['sha256']}, MODEL)
    print(json.dumps(report, indent=2))


def external_test():
    # Only load the artifact generated by this local training command.
    frozen = joblib.load(MODEL)
    x, y, audit = load_data(kerala=False)
    report = {
        'source': audit,
        'label_type': 'Self-reported diagnosis history. Clinical verification unavailable.',
        'selected': frozen['selected'], 'training_sha256': frozen['training_sha256'],
        'frozen_model_sha256': sha256(MODEL),
        'pcos2023_test': metrics(frozen['model'], x, y),
    }
    write_report('external-test.json', report)
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('stage', choices=['train', 'external-test'])
    if parser.parse_args().stage == 'train':
        train()
    else:
        external_test()
