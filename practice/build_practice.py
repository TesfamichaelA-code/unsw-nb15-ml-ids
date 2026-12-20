"""Builds runnable practice copies of the lecture notebooks 05_models and 06_evaluation.

The originals (../05_models.ipynb, ../06_evaluation.ipynb) are left untouched.
Changes are kept to the minimum needed to run on Python 3.14 and to show results:
  * scikit-multiflow (unmaintained since 2020, does not build on Python 3.14) -> river,
    its official successor (same algorithms: KNN with window, Adaptive Random Forest,
    Hoeffding Tree, DDM drift detector);
  * Keras/TensorFlow (no Python 3.14 build) -> scikit-learn MLPClassifier with the
    same 200-100 ReLU architecture;
  * each classifier/clusterer also prints its score, so the practice produces evidence.
Run from assign3/practice/:  ../../.venv/bin/python build_practice.py
"""
import copy
import nbformat as nbf

KERNEL = {"kernelspec": {"name": "python3", "display_name": "Python 3", "language": "python"}}
ACC = '\nfrom sklearn.metrics import accuracy_score\nprint("Accuracy:", round(accuracy_score(test_label, test_pred), 4))'


def src(cell):
    return "".join(cell.source) if isinstance(cell.source, list) else cell.source


def load(path):
    nb = nbf.read(path, as_version=4)
    for c in nb.cells:
        if c.cell_type == "code":
            c.outputs, c.execution_count = [], None
    return nb


def note(text):
    return nbf.v4.new_markdown_cell("> **Practice note:** " + text)


# ---------------------------------------------------------------- 05 models
nb = load("../05_models.ipynb")
cells = nb.cells
patch = {}   # index -> new source
insert_before = {}  # index -> list of new cells

patch[55] = src(cells[55]) + ACC
patch[57] = src(cells[57]).replace("RandomForestClassifier(n_estimators=10)",
                                   "RandomForestClassifier(n_estimators=10, random_state=0)") + ACC
patch[59] = src(cells[59]) + ACC
patch[61] = src(cells[61]).replace("KMeans(n_clusters=2)", "KMeans(n_clusters=2, n_init=10, random_state=0)") + r'''
# how well do the 2 unsupervised clusters line up with the real labels?
from sklearn.metrics import adjusted_rand_score
print(pd.crosstab(train_pred, train_label, rownames=["cluster"], colnames=["label"]))
print("Adjusted Rand index:", round(adjusted_rand_score(train_label, train_pred), 4))'''
patch[63] = src(cells[63]) + r'''
labels, counts = np.unique(train_pred, return_counts=True)
print("clusters found (-1 = noise):", dict(zip(labels.tolist(), counts.tolist())))'''

insert_before[64] = [note(
    "`scikit-multiflow` has not been maintained since 2020 and does not install on Python 3.14. "
    "Its successor is **river** (same authors' community), which offers the same algorithms "
    "used below: KNN with a sliding window, Adaptive Random Forest, Hoeffding Tree and the DDM "
    "drift detector. river learns one sample at a time from a dict, so the cells below use "
    "`learn_one` / `predict_one` instead of `partial_fit` / `predict`, but follow the same "
    "test-then-train (prequential) loop as the lecture.")]

stream_helper = r'''
# helper: river models take one sample at a time as a {feature_index: value} dict
to_dict = lambda row: dict(enumerate(row))
'''
patch[69] = stream_helper + r'''
from river import neighbors
# initialize classifier (KNN over a sliding window of recent samples, like KNNAdwin)
clf = neighbors.KNNClassifier(n_neighbors=3, engine=neighbors.SWINN(maxlen=1000, seed=0))
# fit classifier with the last part of the training set (the window keeps only recent samples)
for x, y in zip(train_features_norm[-1000:], train_label[-1000:]):
    clf.learn_one(to_dict(x), y)'''
stream_loop = r'''
# iterate over the test stream: predict each sample first, then learn from it
test_pred = []
for x, y in zip(test_features_norm, test_label):
    xd = to_dict(x)
    p = clf.predict_one(xd)
    test_pred.append(p if p is not None else 0)
    clf.learn_one(xd, y)
# turn test_pred into numpy array
test_pred = np.array(test_pred)
print(test_pred.shape, test_label.shape)''' + ACC
patch[71] = stream_loop
patch[73] = r'''
from river import forest
# initialize classifier (Adaptive Random Forest with 10 trees)
clf = forest.ARFClassifier(n_models=10, seed=0)
# fit classifier
for x, y in zip(train_features_norm, train_label):
    clf.learn_one(to_dict(x), y)'''
patch[75] = stream_loop
patch[77] = r'''
from river import tree
# initialize classifier
clf = tree.HoeffdingTreeClassifier()
# fit classifier
for x, y in zip(train_features_norm, train_label):
    clf.learn_one(to_dict(x), y)
# initialize classifier 2 (trained only during warning zones, replaces clf on drift)
clf2 = tree.HoeffdingTreeClassifier()'''
patch[79] = r'''
from river.drift.binary import DDM
# initialize drift detector (input: 1 = error, 0 = correct prediction)
drift = DDM()'''
patch[81] = r'''
# create prediction array
test_pred = []
# counter
count = 0
# drift points
drifts = []
# iterate over stream
for x, y in zip(test_features_norm, test_label):
    xd = to_dict(x)
    count += 1
    # predict sample
    p = clf.predict_one(xd)
    p = p if p is not None else 0
    test_pred.append(p)
    # add element to drift detector (1 = classification error)
    drift.update(int(p != y))
    # detect if warning or drift
    if drift.warning_detected:
        # update classifier 2
        clf2.learn_one(xd, y)
    if drift.drift_detected:
        # save drift point to array
        drifts.append(count)
        # change classifiers
        clf = clf2
        # initialize classifier 2 again (the detector resets itself after a drift)
        clf2 = tree.HoeffdingTreeClassifier()
    # update model with new sample
    clf.learn_one(xd, y)
# turn test_pred into numpy array
test_pred = np.array(test_pred)'''
patch[82] = src(cells[82]) + ACC

insert_before[83] = [note(
    "TensorFlow/Keras has no build for Python 3.14, so the same network (two hidden ReLU layers "
    "of 200 and 100 units, 10 epochs, batch size 128, 33% validation split) is trained with "
    "scikit-learn's `MLPClassifier`. `predict_classes` was also removed from current Keras.")]
patch[85] = r'''
from sklearn.neural_network import MLPClassifier
import warnings
from sklearn.exceptions import ConvergenceWarning
warnings.filterwarnings("ignore", category=ConvergenceWarning)   # 10 epochs only, as in the lecture
# initialize network: hidden layers with 200 and 100 units, ReLU, softmax/logistic output
model = MLPClassifier(hidden_layer_sizes=(200, 100), activation="relu", solver="adam",
                      batch_size=128, max_iter=10, early_stopping=True,
                      validation_fraction=0.33, random_state=0)
# fit model with data
model.fit(train_features_norm, train_label)
print("validation accuracy per epoch:", np.round(model.validation_scores_, 4))
# predict classes
test_pred = model.predict(test_features_norm)
print(test_pred.shape, test_label.shape)''' + ACC

new_cells = []
for i, c in enumerate(cells):
    new_cells += insert_before.get(i, [])
    if i in patch:
        c = copy.deepcopy(c)
        c.source = patch[i].strip()
    new_cells.append(c)
new_cells.insert(0, nbf.v4.new_markdown_cell(
    "> **Practice copy** of the lecture notebook `05_models.ipynb`, run on the provided "
    "`brazilian-malware.csv` (50,181 Windows PE files, label 1 = malware). Cells are unchanged "
    "except where marked; score printouts were added after each model."))
nb.cells = new_cells
nb.metadata.update(KERNEL)
nbf.write(nb, "05_models_practice.ipynb")

# ---------------------------------------------------------------- 06 evaluation
nb = load("../06_evaluation.ipynb")
cells = nb.cells
# legend before savefig so it appears in the saved figure, English axis labels
cells[41].source = src(cells[41]).replace('"Recall e Precision"', '"Recall and Precision"') \
    .replace('"Recall e Precision X Threshold"', '"Recall and Precision vs Threshold"') \
    .replace('plt.savefig("rp_graph.png", dpi=300)\nplt.savefig("rp_graph.pdf")\nplt.legend()',
             'plt.legend()\nplt.savefig("rp_graph.png", dpi=300)')
cells[44].source = src(cells[44]).replace("RandomForestClassifier(n_estimators=10)",
                                          "RandomForestClassifier(n_estimators=10, random_state=0)")
cells.insert(0, nbf.v4.new_markdown_cell(
    "> **Practice copy** of the lecture notebook `06_evaluation.ipynb`, run on the provided "
    "`brazilian-malware.csv`. Code is unchanged apart from fixed random seeds and the plot "
    "legend being drawn before the figure is saved."))
nb.metadata.update(KERNEL)
nbf.write(nb, "06_evaluation_practice.ipynb")
print("wrote 05_models_practice.ipynb and 06_evaluation_practice.ipynb")
