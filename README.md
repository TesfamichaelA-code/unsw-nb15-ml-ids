# Machine Learning for Network Intrusion Detection on UNSW-NB15

Assignment 3, Data Analytics for Cybersecurity, Addis Ababa University.
Tesfamichael Abebe (UGR/6551/15), Cyber stream.

**Report:** [UNSW-NB15_ML_Report.pdf](UNSW-NB15_ML_Report.pdf)

Three algorithms from the course lecture (Random Forest, K-Nearest Neighbors, Multi-Layer Perceptron)
are selected, tuned and evaluated against a logistic-regression baseline for detecting attacks in
network flows. The data and preprocessing come from the Assignment 2 EDA of UNSW-NB15. The models
are trained on the official training partition and evaluated once on the official testing partition.

## Results on the official test set (55,945 de-duplicated flows)

| Model | Accuracy | Precision | Recall (detection rate) | F1 | False-positive rate | ROC-AUC |
|---|---|---|---|---|---|---|
| Logistic Regression (baseline) | 0.775 | 0.637 | 0.983 | 0.773 | 0.357 | 0.943 |
| **Random Forest** (recommended) | 0.837 | 0.711 | 0.979 | 0.824 | 0.253 | 0.974 |
| KNN | 0.838 | 0.716 | 0.967 | 0.823 | 0.244 | 0.969 |
| MLP | 0.842 | 0.717 | 0.983 | 0.829 | 0.247 | 0.975 |

All three models detect about 98% of attacks. The weak point is false alarms on normal traffic.
90% of the Random Forest's false alarms are normal flows with source TTL 254, which make up 19% of
normal training flows but 39% of normal test flows. This shift between the partitions explains why
F1 falls from 0.93 in cross-validation to 0.82 on the test set. See section 9 of the report.

## Contents

| Path | What it is |
|---|---|
| `UNSW-NB15_ML_Report.pdf` | The report |
| `unsw_nb15_ml.ipynb` / `.html` | Executed UNSW-NB15 notebook. The `.html` opens in any browser. |
| `build_notebook.py` | Generates `unsw_nb15_ml.ipynb` |
| `practice/` | Lecture notebooks 05 Models and 06 Evaluation, run on the Brazilian Malware dataset, with cell screenshots |
| `data/raw/` | Official UNSW-NB15 training and testing CSVs and the feature descriptions |
| `figures/`, `screenshots/` | Charts and notebook cell screenshots used in the report |
| `results/` | Test and CV metrics, best hyperparameters, per-family detection, TTL ablation, multi-class report |
| `report/build_report.js` | Builds the report (Node.js + `docx`) |

## Reproduce

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python build_notebook.py
jupyter nbconvert --to notebook --execute --inplace unsw_nb15_ml.ipynb   # about 8 minutes on 12 cores
```

Random seeds are fixed (42), so the metrics are reproduced exactly. Timings vary with the machine.

To run the practice notebooks:
1. Put `brazilian-malware.csv` in `datasets/`. The file is 160 MB, too large for GitHub. It comes from
   the course material and from the
   [Brazilian Malware Dataset](https://github.com/fabriciojoc/brazilian-malware-dataset).
2. Run the notebooks in `practice/`.

The practice copies make two substitutions so they run on Python 3.14:
- `scikit-multiflow`, which no longer builds, is replaced by `river`.
- Keras/TensorFlow is replaced by scikit-learn's `MLPClassifier` with the same architecture.

## Data sources

- **UNSW-NB15:** N. Moustafa and J. Slay, "UNSW-NB15: a comprehensive data set for network intrusion
  detection systems", MilCIS 2015. The CSVs come from a Hugging Face mirror of the official partitions.
- **Brazilian Malware Dataset:** F. Ceschin et al. The lecture notebooks 05 and 06 come from the
  course material.
