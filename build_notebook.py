"""Builds unsw_nb15_ml.ipynb. Run from assign3/: ../.venv/bin/python build_notebook.py"""
import nbformat as nbf

cells = []
md = lambda s: cells.append(nbf.v4.new_markdown_cell(s.strip()))
code = lambda s: cells.append(nbf.v4.new_code_cell(s.strip()))

md(r'''
# Machine Learning for Network Intrusion Detection on UNSW-NB15

**Cybersecurity problem (from Assignment 2):** a network intrusion detection system (IDS) must decide,
for every network flow, whether it is normal or an attack, and ideally which attack family it belongs to.
A missed attack (false negative) lets an intruder through; a false alarm (false positive) costs analyst
time and, at scale, buries real alerts.

**Data:** UNSW-NB15, the official **training** partition (175,341 flows) for learning and tuning, and the
official **testing** partition (82,332 flows) kept aside for the final evaluation only.

**Plan (following lectures 05 Models and 06 Evaluation):** reuse the Assignment 2 cleaning and feature
selection, build a leakage-free preprocessing pipeline, select and tune three algorithms
(Random Forest, K-Nearest Neighbors, Multi-Layer Perceptron) against a logistic-regression baseline,
then evaluate with accuracy, precision, recall, F1, ROC/PR curves, confusion matrices, thresholds and
k-fold cross-validation.
''')

md("## 0. Setup")
code(r'''
import time, json, hashlib, warnings
from pathlib import Path
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
import seaborn as sns
import sklearn
from sklearn.pipeline import Pipeline
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import StandardScaler, OneHotEncoder, FunctionTransformer
from sklearn.model_selection import (StratifiedKFold, RandomizedSearchCV, GridSearchCV,
                                     cross_val_predict, train_test_split)
from sklearn.ensemble import RandomForestClassifier
from sklearn.neighbors import KNeighborsClassifier
from sklearn.neural_network import MLPClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.dummy import DummyClassifier
from sklearn.inspection import permutation_importance
from sklearn.exceptions import ConvergenceWarning
from sklearn.metrics import (accuracy_score, precision_score, recall_score, f1_score, roc_auc_score,
                             average_precision_score, confusion_matrix, roc_curve,
                             precision_recall_curve, classification_report)

warnings.filterwarnings("ignore", category=ConvergenceWarning)
sklearn.set_config(working_memory=256)
pd.set_option("display.max_columns", 30); pd.set_option("display.width", 160)
pd.set_option("display.float_format", "{:.4f}".format)
sns.set_theme(style="whitegrid", context="notebook", font_scale=.9)
RS = 42                                   # one seed everywhere -> reproducible results
RAW, FIG, RES = Path("data/raw"), Path("figures"), Path("results")
FIG.mkdir(exist_ok=True); RES.mkdir(exist_ok=True)
print("pandas", pd.__version__, "| numpy", np.__version__, "| scikit-learn", sklearn.__version__)
''')

md(r'''
## 1. Load the official train and test partitions
The two partitions were produced by the dataset authors from different capture periods, so the test set is
a fair stand-in for "future traffic". The test set is **not touched** until Section 7.
''')
code(r'''
files = {"train": RAW / "UNSW_NB15_training-set.csv", "test": RAW / "UNSW_NB15_testing-set.csv"}
train_raw, test_raw = pd.read_csv(files["train"]), pd.read_csv(files["test"])
for name, f in files.items():
    print(f"{name:5s} {f.name:28s} SHA-256 {hashlib.sha256(f.read_bytes()).hexdigest()[:16]}...")
pd.DataFrame({"rows": [len(train_raw), len(test_raw)], "columns": [train_raw.shape[1], test_raw.shape[1]],
              "attack share": [train_raw.label.mean(), test_raw.label.mean()],
              "same column order": [True, list(train_raw.columns) == list(test_raw.columns)]},
             index=["train", "test"])
''')

md(r'''
## 2. Preprocessing (same rules as Assignment 2, applied to both partitions)
* drop the row identifier `id` (it would let a model memorise row order);
* remove exact duplicate flows (38.6% of the training set in Assignment 2);
* replace the placeholder service `-` with `none`;
* drop the single malformed `state == "no"` training row.
''')
code(r'''
def clean(df):
    out = df.drop(columns="id").drop_duplicates().copy()
    out["service"] = out["service"].replace("-", "none")
    return out[out["state"] != "no"]

train, test = clean(train_raw), clean(test_raw)
overlap = len(test.merge(train, how="inner"))
summary = pd.DataFrame({
    "raw rows": [len(train_raw), len(test_raw)],
    "duplicates removed": [len(train_raw) - len(train), len(test_raw) - len(test)],
    "clean rows": [len(train), len(test)],
    "normal": [(train.label == 0).sum(), (test.label == 0).sum()],
    "attack": [(train.label == 1).sum(), (test.label == 1).sum()],
    "attack share": [train.label.mean(), test.label.mean()]}, index=["train", "test"])
print(f"Test flows identical to a training flow: {overlap} ({overlap/len(test):.1%}) - kept, too few to matter")
print("Missing values:", int(train.isna().sum().sum()), "(train),", int(test.isna().sum().sum()), "(test)")
summary
''')

md(r'''
**Feature selection.** We keep the 21 features chosen in the Assignment 2 EDA: 18 numeric features that carry
signal without being near-duplicates of each other (|r| > 0.95 pairs removed) and the 3 categorical
protocol/service/state fields. `label` is the binary target; `attack_cat` is used for the multi-class model.
''')
code(r'''
NUM = ["dur", "spkts", "dpkts", "sbytes", "dbytes", "rate", "sttl", "dttl", "sload", "dload",
       "sinpkt", "tcprtt", "smean", "dmean", "ct_srv_src", "ct_state_ttl", "ct_dst_src_ltm",
       "ct_src_dport_ltm"]
CAT = ["proto", "service", "state"]
X_train, y_train, cat_train = train[NUM + CAT], train["label"].to_numpy(), train["attack_cat"]
X_test,  y_test,  cat_test  = test[NUM + CAT],  test["label"].to_numpy(),  test["attack_cat"]
print("X_train", X_train.shape, "| X_test", X_test.shape)
print("Categories only seen in test:",
      {c: sorted(set(X_test[c]) - set(X_train[c])) for c in CAT if set(X_test[c]) - set(X_train[c])})
pd.concat([cat_train.value_counts().rename("train"), cat_test.value_counts().rename("test")], axis=1)
''')

md(r'''
**Preprocessing pipeline.** Every transformation is learned on the training data only (inside a scikit-learn
`Pipeline`), so no information from validation folds or the test set leaks into training:
* numeric: `log1p` (the EDA showed byte, packet and load features are extremely right-skewed) then
  standardisation (zero mean, unit variance), which distance-based KNN and gradient-trained MLP need;
* categorical: one-hot encoding; protocol values seen fewer than 100 times are pooled into one
  "infrequent" column, and categories that appear only in the test set (`ACC`, `CLO` states) map to it too.
''')
code(r'''
def make_prep():
    log_scale = Pipeline([("log1p", FunctionTransformer(np.log1p, feature_names_out="one-to-one")),
                          ("scale", StandardScaler())])
    onehot = OneHotEncoder(handle_unknown="infrequent_if_exist", min_frequency=100, sparse_output=False)
    return ColumnTransformer([("num", log_scale, NUM), ("cat", onehot, CAT)])

prep = make_prep().fit(X_train)
names = prep.get_feature_names_out()
print(f"{len(NUM)} numeric + {len(CAT)} categorical columns  ->  {len(names)} model inputs")
print("one-hot columns:", [n.split("__")[1] for n in names if n.startswith("cat__")])

fig, ax = plt.subplots(1, 3, figsize=(13, 3.2))
ax[0].hist(X_train["sbytes"], bins=60, color="#4C72B0"); ax[0].set_title("sbytes (raw)"); ax[0].set_yscale("log")
Z = pd.DataFrame(prep.transform(X_train), columns=names)
ax[1].hist(Z["num__sbytes"], bins=60, color="#55A868"); ax[1].set_title("sbytes after log1p + scaling")
skew = pd.DataFrame({"raw": X_train[NUM].skew(), "transformed": Z[[f"num__{c}" for c in NUM]].skew().values})
skew.abs().sort_values("raw").plot.barh(ax=ax[2], color=["#C44E52", "#55A868"], width=.8)
ax[2].set_title("|skewness| per numeric feature"); ax[2].set_xscale("log")
plt.tight_layout(); plt.savefig(FIG / "01_preprocessing.png", dpi=150); plt.show()
''')

md(r'''
## 3. Algorithm selection
The lecture presents KNN, Random Forest, SVM and MLP classifiers. Three were selected for this problem:

| Algorithm | Why it fits UNSW-NB15 (evidence from the Assignment 2 EDA) |
|---|---|
| **Random Forest** | The strongest signals are threshold rules (e.g. `sttl` = 31 is always normal, 254 mostly attack). Trees learn such cut-points directly, are insensitive to skew and outliers, handle mixed numeric/categorical inputs and report feature importance, which analysts need to trust an alert. |
| **K-Nearest Neighbors** | PCA showed attack families form compact, separated regions (5 components explain 90% of variance). KNN exploits this locality with no assumptions about the decision boundary; it is a strong, simple non-parametric reference. |
| **Multi-Layer Perceptron** | Learns non-linear feature interactions (volume x direction x protocol) that single features miss; it is the neural-network family the lecture builds up to and scales to large data. |
| Logistic Regression (baseline) | A linear model; shows how much the non-linear models really add. |

**SVM was not selected:** kernel SVM training time grows between quadratically and cubically with the
number of samples (107,738 training flows), and a linear SVM would duplicate the logistic baseline.
''')
code(r'''
def scores(y, proba, thr=0.5):
    """Lecture 06 metrics; 'attack' (1) is the positive class."""
    pred = (proba >= thr).astype(int)
    tn, fp, fn, tp = confusion_matrix(y, pred, labels=[0, 1]).ravel()
    return {"Accuracy": accuracy_score(y, pred), "Precision": precision_score(y, pred, zero_division=0),
            "Recall (DR)": recall_score(y, pred), "F1": f1_score(y, pred),
            "FPR": fp / (fp + tn), "ROC-AUC": roc_auc_score(y, proba),
            "PR-AUC": average_precision_score(y, proba)}

def pipe(model):
    return Pipeline([("prep", make_prep()), ("model", model)])

# Baselines: majority class and a linear model, scored with 5-fold CV on the training set
cv5 = StratifiedKFold(5, shuffle=True, random_state=RS)
base = {"Majority class": DummyClassifier(strategy="most_frequent"),
        "Logistic Regression": LogisticRegression(max_iter=2000)}
rows = {}
for name, m in base.items():
    oof = cross_val_predict(pipe(m), X_train, y_train, cv=cv5, method="predict_proba", n_jobs=5)[:, 1]
    rows[name] = scores(y_train, oof)
pd.DataFrame(rows).T
''')

md(r'''
## 4. Hyperparameter optimisation
Each algorithm is tuned with **3-fold stratified cross-validation** on a stratified 30,000-flow sample of the
training set (tuning on all 107k flows would take hours for KNN and MLP and gives the same ranking). The
selection metric is **F1 for the attack class**, which balances detection rate against false alarms.
''')
code(r'''
X_tune, _, y_tune, _ = train_test_split(X_train, y_train, train_size=30_000, stratify=y_train, random_state=RS)
cv3 = StratifiedKFold(3, shuffle=True, random_state=RS)
searches = {}

t = time.time()
searches["Random Forest"] = RandomizedSearchCV(
    pipe(RandomForestClassifier(random_state=RS, n_jobs=1)),
    {"model__n_estimators": [100, 200, 300], "model__max_depth": [None, 15, 25, 35],
     "model__min_samples_leaf": [1, 2, 4], "model__max_features": ["sqrt", 0.3, 0.5],
     "model__class_weight": [None, "balanced"]},
    n_iter=15, scoring="f1", cv=cv3, n_jobs=-1, random_state=RS).fit(X_tune, y_tune)
print(f"Random Forest: 15 candidates x 3 folds in {time.time()-t:.0f}s")

t = time.time()
searches["KNN"] = GridSearchCV(
    pipe(KNeighborsClassifier()),
    {"model__n_neighbors": [1, 3, 5, 9, 15, 25, 41], "model__weights": ["uniform", "distance"],
     "model__p": [1, 2]},
    scoring="f1", cv=cv3, n_jobs=6).fit(X_tune, y_tune)
print(f"KNN: 28 candidates x 3 folds in {time.time()-t:.0f}s")

t = time.time()
searches["MLP"] = RandomizedSearchCV(
    pipe(MLPClassifier(early_stopping=True, max_iter=300, random_state=RS)),
    {"model__hidden_layer_sizes": [(64,), (128,), (128, 64), (200, 100), (256, 128, 64)],
     "model__alpha": [1e-5, 1e-4, 1e-3, 1e-2], "model__learning_rate_init": [1e-3, 3e-3, 1e-2],
     "model__batch_size": [128, 256]},
    n_iter=12, scoring="f1", cv=cv3, n_jobs=-1, random_state=RS).fit(X_tune, y_tune)
print(f"MLP: 12 candidates x 3 folds in {time.time()-t:.0f}s")

best_params = {n: {k.replace("model__", ""): v for k, v in s.best_params_.items()} for n, s in searches.items()}
pd.DataFrame({"best CV F1": {n: s.best_score_ for n, s in searches.items()},
              "best hyperparameters": {n: str(p) for n, p in best_params.items()}})
''')

code(r'''
fig, ax = plt.subplots(1, 3, figsize=(14, 3.6))
k = pd.DataFrame(searches["KNN"].cv_results_)
for (w, p), g in k.groupby(["param_model__weights", "param_model__p"]):
    ax[0].plot(g["param_model__n_neighbors"], g["mean_test_score"], marker="o",
               label=f"{w}, {'Manhattan' if p == 1 else 'Euclidean'}")
ax[0].set(xlabel="k (neighbours)", ylabel="CV F1", title="KNN: F1 vs k"); ax[0].legend(fontsize=7)
for a, n in zip(ax[1:], ["Random Forest", "MLP"]):
    r = pd.DataFrame(searches[n].cv_results_).sort_values("mean_test_score")
    a.errorbar(range(len(r)), r["mean_test_score"], yerr=r["std_test_score"], fmt="o", capsize=3)
    a.set(xlabel="candidate (sorted)", ylabel="CV F1", title=f"{n}: {len(r)} random candidates")
plt.tight_layout(); plt.savefig(FIG / "02_tuning.png", dpi=150); plt.show()
''')

md(r'''
## 5. Train the tuned models on the full training set
The best configuration of each algorithm is refitted on all 107,738 clean training flows. Training and
prediction times matter for an IDS that must keep up with live traffic.
''')
code(r'''
models = {"Logistic Regression": pipe(LogisticRegression(max_iter=2000)),
          "Random Forest": pipe(RandomForestClassifier(**best_params["Random Forest"], random_state=RS, n_jobs=-1)),
          "KNN": pipe(KNeighborsClassifier(**best_params["KNN"], n_jobs=-1)),
          "MLP": pipe(MLPClassifier(**best_params["MLP"], early_stopping=True, max_iter=300, random_state=RS))}
proba, timing = {}, {}
for name, m in models.items():
    t0 = time.time(); m.fit(X_train, y_train); t1 = time.time()
    proba[name] = m.predict_proba(X_test)[:, 1]; t2 = time.time()
    timing[name] = {"fit (s)": t1 - t0, "predict test (s)": t2 - t1,
                    "flows / second": len(X_test) / (t2 - t1)}
pd.DataFrame(timing).T
''')

md(r'''
## 6. k-fold cross-validation (lecture 06 "Validation")
5-fold stratified cross-validation of the tuned models on the full training set. The out-of-fold
probabilities are kept: they are used to choose a decision threshold in Section 8 without touching the test set.
''')
code(r'''
oof, cv_rows = {}, []
for name, m in models.items():
    oof[name] = cross_val_predict(m, X_train, y_train, cv=cv5, method="predict_proba",
                                  n_jobs=1 if name == "Random Forest" else 5)[:, 1]
    for fold, (_, idx) in enumerate(cv5.split(X_train, y_train)):
        cv_rows.append({"model": name, "fold": fold + 1, **scores(y_train[idx], oof[name][idx])})
cv_df = pd.DataFrame(cv_rows)
cv_summary = cv_df.groupby("model")[["Accuracy", "Precision", "Recall (DR)", "F1", "ROC-AUC"]].agg(["mean", "std"])
cv_summary
''')
code(r'''
fig, ax = plt.subplots(1, 2, figsize=(11, 3.4))
order = ["Logistic Regression", "Random Forest", "KNN", "MLP"]
for a, metric in zip(ax, ["F1", "ROC-AUC"]):
    sns.boxplot(data=cv_df, x="model", y=metric, order=order, ax=a, color="#8DA0CB")
    sns.stripplot(data=cv_df, x="model", y=metric, order=order, ax=a, color="k", size=4)
    a.set(xlabel="", title=f"5-fold CV {metric} (training set)"); a.tick_params(axis="x", labelsize=8)
plt.tight_layout(); plt.savefig(FIG / "03_cv_boxplot.png", dpi=150); plt.show()
''')

md(r'''
## 7. Evaluation on the held-out official test set
All metrics use **attack as the positive class**: recall is the detection rate (DR) and FPR is the share of
normal flows wrongly raised as alerts.
''')
code(r'''
test_df = pd.DataFrame({n: scores(y_test, p) for n, p in proba.items()}).T
test_df["CV F1 (train)"] = cv_df.groupby("model")["F1"].mean()
test_df["F1 drop"] = test_df["CV F1 (train)"] - test_df["F1"]
test_df.to_csv(RES / "test_metrics.csv")
test_df.style.format("{:.4f}").highlight_max(subset=["Accuracy", "Precision", "Recall (DR)", "F1", "ROC-AUC", "PR-AUC"], color="#c7e9c0").highlight_min(subset=["FPR"], color="#c7e9c0")
''')
code(r'''
fig, ax = plt.subplots(1, 4, figsize=(16, 3.6))
for a, (name, p) in zip(ax, proba.items()):
    cm = confusion_matrix(y_test, (p >= .5).astype(int))
    pct = cm / cm.sum(axis=1, keepdims=True)
    labels = np.array([[f"{c:,}\n{q:.1%}" for c, q in zip(r1, r2)] for r1, r2 in zip(cm, pct)])
    sns.heatmap(pct, annot=labels, fmt="", cmap="Blues", vmin=0, vmax=1, cbar=False, ax=a,
                xticklabels=["Normal", "Attack"], yticklabels=["Normal", "Attack"])
    a.set(title=name, xlabel="Predicted", ylabel="Actual")
plt.tight_layout(); plt.savefig(FIG / "04_confusion_matrices.png", dpi=150); plt.show()
''')
code(r'''
fig, ax = plt.subplots(1, 2, figsize=(12, 4.4))
for name, p in proba.items():
    fpr, tpr, _ = roc_curve(y_test, p)
    ax[0].plot(fpr, tpr, label=f"{name} (AUC {roc_auc_score(y_test, p):.3f})")
    prec, rec, _ = precision_recall_curve(y_test, p)
    ax[1].plot(rec, prec, label=f"{name} (AP {average_precision_score(y_test, p):.3f})")
ax[0].plot([0, 1], [0, 1], "k--", lw=1); ax[0].set(xlabel="False positive rate", ylabel="True positive rate (detection rate)", title="ROC curve - test set")
ax[1].axhline(y_test.mean(), color="k", ls="--", lw=1, label=f"chance ({y_test.mean():.2f})")
ax[1].set(xlabel="Recall (detection rate)", ylabel="Precision", title="Precision-recall curve - test set")
for a in ax: a.legend(fontsize=8, loc="lower right" if a is ax[0] else "lower left")
plt.tight_layout(); plt.savefig(FIG / "05_roc_pr.png", dpi=150); plt.show()
''')

md(r'''
## 8. Decision threshold (lecture 06 "Using Thresholds")
A probability cut-off of 0.5 is arbitrary. The threshold is chosen on the **out-of-fold training
probabilities** (maximum F1), then applied unchanged to the test set.
''')
code(r'''
best = cv_df.groupby("model")["F1"].mean().drop("Logistic Regression").idxmax()
print("Best model by cross-validated F1:", best)
grid = np.arange(0.05, 0.96, 0.025)
curve = lambda y, p: pd.DataFrame([{"threshold": t, "Precision": precision_score(y, p >= t, zero_division=0),
                                     "Recall": recall_score(y, p >= t), "F1": f1_score(y, p >= t),
                                     "FPR": ((p >= t) & (y == 0)).sum() / (y == 0).sum()} for t in grid])
cv_curve, te_curve = curve(y_train, oof[best]), curve(y_test, proba[best])
thr = float(cv_curve.loc[cv_curve.F1.idxmax(), "threshold"])
fig, ax = plt.subplots(1, 2, figsize=(12, 3.8), sharey=True)
for a, c, title in [(ax[0], cv_curve, "out-of-fold (training)"), (ax[1], te_curve, "test set")]:
    a.plot(c.threshold, c.Recall, label="Recall", color="goldenrod")
    a.plot(c.threshold, c.Precision, label="Precision", color="green")
    a.plot(c.threshold, c.F1, label="F1", color="#4C72B0", ls="--")
    a.plot(c.threshold, c.FPR, label="FPR", color="#C44E52", ls=":")
    a.axvline(thr, color="grey", lw=1); a.set(xlabel="Threshold", title=f"{best}: {title}")
ax[0].legend(fontsize=8); plt.tight_layout(); plt.savefig(FIG / "06_threshold.png", dpi=150); plt.show()
thr_rows = {f"{n} @ 0.5": scores(y_test, proba[n]) for n in models}
for n in models:
    c = curve(y_train, oof[n]); t_n = float(c.loc[c.F1.idxmax(), "threshold"])
    thr_rows[f"{n} @ {t_n:.3f} (CV-tuned)"] = scores(y_test, proba[n], t_n)
pd.DataFrame(thr_rows).T[["Accuracy", "Precision", "Recall (DR)", "F1", "FPR"]]
''')

md(r'''
## 9. Which features drive the decisions?
Two views for the Random Forest: impurity importance (how much each feature splits the training data,
one-hot columns summed back to their feature) and **permutation importance on the test set** (how much F1
drops when a feature is shuffled), which measures what the model actually relies on for unseen traffic.
''')
code(r'''
rf = models["Random Forest"]
imp = pd.Series(rf.named_steps["model"].feature_importances_, index=names)
imp = imp.groupby(lambda s: s.split("__")[1].split("_")[0] if s.startswith("cat__") else s.split("__")[1]).sum()
Xs = X_test.sample(10_000, random_state=RS); ys = y_test[X_test.index.get_indexer(Xs.index)]
perm = permutation_importance(rf, Xs, ys, scoring="f1", n_repeats=5, random_state=RS, n_jobs=1)
perm = pd.Series(perm.importances_mean, index=Xs.columns)
fig, ax = plt.subplots(1, 2, figsize=(12, 4.6))
imp.sort_values().tail(15).plot.barh(ax=ax[0], color="#4C72B0"); ax[0].set_title("RF impurity importance (training)")
perm.sort_values().tail(15).plot.barh(ax=ax[1], color="#DD8452"); ax[1].set_title("Permutation importance: F1 drop on test")
plt.tight_layout(); plt.savefig(FIG / "07_feature_importance.png", dpi=150); plt.show()
pd.DataFrame({"impurity": imp, "permutation (test F1 drop)": perm}).sort_values("impurity", ascending=False).head(8)
''')

md(r'''
## 10. Does the model depend on the TTL "shortcut"?
The EDA found that `sttl`/`dttl` values are tied to the testbed hosts (TTL 31 only ever normal, 254/62 mostly
attack). A detector that leans on such artefacts may not transfer to another network. We retrain the
tuned Random Forest **without** `sttl`, `dttl` and `ct_state_ttl` and compare.
''')
code(r'''
TTL = ["sttl", "dttl", "ct_state_ttl"]
NUM_FULL = NUM.copy()
NUM = [c for c in NUM_FULL if c not in TTL]            # make_prep() reads NUM
rf_nottl = pipe(RandomForestClassifier(**best_params["Random Forest"], random_state=RS, n_jobs=-1))
rf_nottl.fit(X_train.drop(columns=TTL), y_train)
p_nottl = rf_nottl.predict_proba(X_test.drop(columns=TTL))[:, 1]
NUM = NUM_FULL                                       # restore
ablation = pd.DataFrame({"RF, all 21 features": scores(y_test, proba["Random Forest"]),
                         "RF, without TTL features": scores(y_test, p_nottl)}).T
ablation.loc["change"] = ablation.iloc[1] - ablation.iloc[0]
ablation
''')

md(r'''
## 11. Error analysis: detection rate per attack family
Share of each test-set category labelled "attack" by each model (for `Normal` this is the false-positive
rate, lower is better; for attack families it is the detection rate, higher is better).
''')
code(r'''
fam = pd.DataFrame({n: pd.Series((p >= .5).astype(int), index=cat_test.index).groupby(cat_test).mean()
                    for n, p in proba.items()})
fam.insert(0, "test flows", cat_test.value_counts())
fam = fam.sort_values("test flows", ascending=False)
plt.figure(figsize=(8, 4.6))
sns.heatmap(fam.drop(columns="test flows"), annot=True, fmt=".1%", cmap="RdYlGn", vmin=0, vmax=1,
            yticklabels=[f"{i} (n={n:,})" for i, n in fam["test flows"].items()])
plt.title("Share flagged as attack (Normal row = false-positive rate)")
plt.tight_layout(); plt.savefig(FIG / "08_family_detection.png", dpi=150); plt.show()
fam
''')

md(r'''
**Why are so many normal test flows flagged?** Break the Random Forest's false positives down by the
source TTL and connection state of the normal flows, and compare how common each group is among normal
flows in the training and test partitions. The TTL-free model from Section 10 is shown alongside.
''')
code(r'''
normal = test[test.label == 0].assign(fp=proba["Random Forest"][test.label.to_numpy() == 0] >= .5,
                                      fp_nottl=p_nottl[test.label.to_numpy() == 0] >= .5)
train_normal = train[train.label == 0]
def fp_table(col, top=4):
    g = normal.groupby(col).agg(test_flows=("fp", "size"), FPR_RF=("fp", "mean"), FPR_RF_noTTL=("fp_nottl", "mean"))
    g["share of all false positives"] = normal[normal.fp].groupby(col).size() / normal.fp.sum()
    g["share of train normals"] = train_normal[col].value_counts(normalize=True)
    g["share of test normals"] = normal[col].value_counts(normalize=True)
    return g.sort_values("test_flows", ascending=False).head(top).fillna(0)
by_ttl, by_state = fp_table("sttl"), fp_table("state")
fig, ax = plt.subplots(1, 2, figsize=(12, 3.6))
by_ttl[["share of train normals", "share of test normals"]].plot.bar(ax=ax[0], color=["#8DA0CB", "#FC8D62"], rot=0)
ax[0].set(title="Normal flows by source TTL: train vs test", xlabel="sttl", ylabel="share of normal flows")
by_ttl[["FPR_RF", "FPR_RF_noTTL"]].plot.bar(ax=ax[1], color=["#4C72B0", "#55A868"], rot=0)
ax[1].set(title="False-positive rate of normal test flows by sttl", xlabel="sttl", ylabel="FPR")
ax[1].legend(["RF, all features", "RF, without TTL features"])
plt.tight_layout(); plt.savefig(FIG / "08b_false_positives.png", dpi=150); plt.show()
print(f"Normal test flows flagged: {normal.fp.sum():,} of {len(normal):,}")
pd.concat({"by source TTL (sttl)": by_ttl, "by connection state": by_state})
''')

md(r'''
## 12. Multi-class model: naming the attack family
The tuned Random Forest is retrained to predict `attack_cat` (10 classes). `class_weight="balanced_subsample"`
counteracts the imbalance found in the EDA (19,844 Exploits vs 127 Worms in the clean training set).
''')
code(r'''
mc_params = {**best_params["Random Forest"], "class_weight": "balanced_subsample"}
rf_mc = pipe(RandomForestClassifier(**mc_params, random_state=RS, n_jobs=-1)).fit(X_train, cat_train)
pred_mc = rf_mc.predict(X_test)
rep = pd.DataFrame(classification_report(cat_test, pred_mc, output_dict=True, zero_division=0)).T
print(f"Multi-class accuracy {accuracy_score(cat_test, pred_mc):.4f} | macro F1 {rep.loc['macro avg', 'f1-score']:.4f}"
      f" | weighted F1 {rep.loc['weighted avg', 'f1-score']:.4f}")
rep.round(3)
''')
code(r'''
classes = fam.index.tolist()
cm = confusion_matrix(cat_test, pred_mc, labels=classes)
plt.figure(figsize=(8.5, 6.5))
sns.heatmap(cm / cm.sum(axis=1, keepdims=True), annot=True, fmt=".2f", cmap="Blues", vmin=0, vmax=1,
            xticklabels=classes, yticklabels=classes, annot_kws={"size": 7})
plt.xlabel("Predicted"); plt.ylabel("Actual"); plt.title("Multi-class RF - row-normalised confusion matrix (test)")
plt.tight_layout(); plt.savefig(FIG / "09_multiclass_cm.png", dpi=150); plt.show()
''')

md("## 13. Save results")
code(r'''
cv_summary.to_csv(RES / "cv_metrics.csv"); fam.to_csv(RES / "family_detection.csv")
rep.to_csv(RES / "multiclass_report.csv"); ablation.to_csv(RES / "ttl_ablation.csv")
json.dump({"best_params": {n: {k: (list(v) if isinstance(v, tuple) else v) for k, v in p.items()}
                           for n, p in best_params.items()},
           "best_model": best, "cv_tuned_threshold": thr}, open(RES / "best_params.json", "w"), indent=2, default=str)
print(sorted(p.name for p in RES.iterdir())); print(sorted(p.name for p in FIG.iterdir()))
''')

nb = nbf.v4.new_notebook(cells=cells, metadata={"kernelspec": {"name": "python3", "display_name": "Python 3", "language": "python"}})
nbf.write(nb, "unsw_nb15_ml.ipynb")
print(f"wrote unsw_nb15_ml.ipynb with {len(cells)} cells")
