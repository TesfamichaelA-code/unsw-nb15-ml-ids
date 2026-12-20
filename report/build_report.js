// Builds UNSW-NB15_ML_Report.docx. Run from assign3/: node report/build_report.js
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow, TableCell,
  WidthType, ShadingType, BorderStyle, ImageRun, PageBreak, LevelFormat, Footer, Header, PageNumber,
  TableOfContents,
} = require("docx");

const ROOT = path.resolve(__dirname, "..");
const pad = (n) => String(n).padStart(2, "0");
const SHOT = (n) => path.join(ROOT, "screenshots", `cell_${pad(n)}_code.png`);
const PSHOT = (nb, n) => path.join(ROOT, "practice", `shots${nb}`, `cell_${pad(n)}_code.png`);
const FIGP = (f) => path.join(ROOT, "figures", f);

const FONT = "Times New Roman";
const INK = "1F2937", MUTED = "6B7280", ACCENT = "1E3A5F", RULE = "D1D5DB", TINT = "F3F4F6";
const TEXT_W = 9638;
const MAX_PX = 640;

const run = (t, o = {}) => new TextRun({ text: t, font: FONT, color: INK, ...o });
const parts = (x) => (Array.isArray(x) ? x : [x]).map((p) => (typeof p === "string" ? run(p) : p));
const P = (x, o = {}) => new Paragraph({ spacing: { after: 120, line: 276 }, alignment: AlignmentType.JUSTIFIED, ...o, children: parts(x) });
const B = (t) => run(t, { bold: true });
const I = (t) => run(t, { italics: true });
const C = (t) => new TextRun({ text: t, font: "Courier New", size: 19, color: "374151" });
const H1 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(t)] });
const H2 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(t)] });
const bullet = (x) => new Paragraph({ numbering: { reference: "bul", level: 0 }, spacing: { after: 60, line: 264 }, children: parts(x) });
const numbered = (x) => new Paragraph({ numbering: { reference: "num", level: 0 }, spacing: { after: 80, line: 264 }, children: parts(x) });
const gap = () => new Paragraph({ spacing: { after: 120 }, children: [] });

let figNo = 0;
function figure(file, caption, maxPx = MAX_PX) {
  const b = fs.readFileSync(file);
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20);
  const width = Math.min(maxPx, w), height = Math.round((h * width) / w);
  figNo += 1;
  return [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 60 }, keepNext: true,
      children: [new ImageRun({ type: "png", data: b, transformation: { width, height },
        altText: { title: `Figure ${figNo}`, description: caption, name: path.basename(file) } })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 220 },
      children: [run(`Figure ${figNo}. `, { bold: true, size: 18, color: MUTED }), run(caption, { size: 18, color: MUTED })] }),
  ];
}
const shot = (n, caption, maxPx) => figure(SHOT(n), caption, maxPx);
const pshot = (nb, n, caption, maxPx) => figure(PSHOT(nb, n), caption, maxPx);
const fig = (f, caption, maxPx) => figure(FIGP(f), caption, maxPx);

const cellBorder = { style: BorderStyle.SINGLE, size: 4, color: RULE };
const borders = { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder };
function table(widths, header, rows, { size = 18, bold = [] } = {}) {
  const mk = (txt, i, head, strong) => new TableCell({
    width: { size: widths[i], type: WidthType.DXA }, borders,
    shading: { type: ShadingType.CLEAR, color: "auto", fill: head ? ACCENT : strong ? "EEF2F7" : "FFFFFF" },
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: String(txt).split("\n").map((line) => new Paragraph({ spacing: { after: 0, line: 252 },
      children: [run(line, { size, bold: head || strong, color: head ? "FFFFFF" : INK })] })),
  });
  return new Table({ width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA }, columnWidths: widths,
    rows: [new TableRow({ tableHeader: true, children: header.map((h, i) => mk(h, i, true, false)) }),
      ...rows.map((r, ri) => new TableRow({ cantSplit: true, children: r.map((c, i) => mk(c, i, false, bold.includes(ri))) }))] });
}
const callout = (title, body) => new Table({
  width: { size: TEXT_W, type: WidthType.DXA }, columnWidths: [TEXT_W],
  rows: [new TableRow({ children: [new TableCell({
    width: { size: TEXT_W, type: WidthType.DXA }, shading: { type: ShadingType.CLEAR, fill: TINT, color: "auto" },
    borders: { top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" }, bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
      right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" }, left: { style: BorderStyle.SINGLE, size: 24, color: ACCENT } },
    margins: { top: 140, bottom: 140, left: 240, right: 200 },
    children: [new Paragraph({ spacing: { after: 60 }, children: [run(title, { bold: true, color: ACCENT })] }),
      ...body.map((x) => new Paragraph({ spacing: { after: 50, line: 264 }, children: parts(x) }))],
  })] })],
});

const children = [];

// ---------- cover ----------
children.push(
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 1000, after: 240 }, children: [new ImageRun({
    type: "png", data: fs.readFileSync(path.join(__dirname, "aau_banner.png")), transformation: { width: 620, height: 165 },
    altText: { title: "Addis Ababa University", description: "Addis Ababa University banner and seal", name: "aau_banner.png" } })] }),
  new Paragraph({ spacing: { before: 120, after: 120 }, children: [run("ASSIGNMENT 3 · DATA ANALYTICS FOR CYBERSECURITY", { size: 22, bold: true, color: MUTED, characterSpacing: 30 })] }),
  new Paragraph({ spacing: { after: 200 }, children: [run("Machine Learning for Network Intrusion Detection on UNSW-NB15", { size: 48, bold: true, color: ACCENT })] }),
  new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: ACCENT, space: 8 } }, spacing: { after: 400 },
    children: [run("Selecting, tuning and evaluating Random Forest, K-Nearest Neighbors and Multi-Layer Perceptron detectors, and what their errors say about deploying an intrusion detection system", { size: 24, color: MUTED })] }),
  table([2600, 7038], ["Item", "Detail"], [
    ["Prepared by", "Tesfamichael Abebe"],
    ["ID", "UGR/6551/15"],
    ["Stream", "Cyber"],
    ["Date", "20 December 2026"],
    ["Dataset", "UNSW-NB15 official training (175,341 flows) and testing (82,332 flows) partitions; lecture practice on the Brazilian Malware dataset (50,181 files)"],
    ["Algorithms", "Random Forest, K-Nearest Neighbors, Multi-Layer Perceptron; Logistic Regression baseline"],
    ["Tools", "Python 3.14.4, Jupyter, scikit-learn 1.10.0, pandas 3.1.1, NumPy 2.5.5, matplotlib, seaborn, river 0.27.0"],
    ["Deliverables", "This report. Code, executed notebooks, figures, screenshots and results: https://github.com/TesfamichaelA-code/unsw-nb15-ml-ids"],
  ], { size: 20 }),
  new Paragraph({ children: [new PageBreak()] }),
  new Paragraph({ spacing: { after: 200 }, children: [run("Contents", { size: 32, bold: true, color: ACCENT })] }),
  new TableOfContents("Contents", { hyperlink: true, headingStyleRange: "1-2" }),
  new Paragraph({ children: [new PageBreak()] }),
);

// ---------- 1 ----------
children.push(
  H1("1. Introduction and the cybersecurity problem"),
  P("Assignment 2 explored UNSW-NB15, a benchmark of labelled network flows, to understand how attacks differ from normal traffic. This assignment takes the next step: it trains machine-learning models that make the decision an intrusion detection system (IDS) makes for every flow on a network, namely normal or attack, and, as a harder second task, which attack family."),
  P("Two kinds of error matter, and they do not cost the same:"),
  bullet([B("False negative (missed attack): "), run("an intruder's traffic passes unnoticed. The detection rate (recall on the attack class) measures how many attacks are caught.")]),
  bullet([B("False positive (false alarm): "), run("a normal connection raises an alert. The false-positive rate (FPR) matters because a security operations centre sees millions of normal flows a day; even a few percent of false alarms buries real incidents (alert fatigue).")]),
  P("Following the lectures 05 Models and 06 Evaluation, the work has two parts. Section 2 runs the lecture notebooks on the Brazilian Malware data provided with the assignment. Sections 3 to 10 apply the same methods to the UNSW-NB15 problem: preprocessing, algorithm selection, hyperparameter optimisation, evaluation of three algorithms against a baseline, and interpretation of the results."),
  callout("Main findings", [
    [B("All three algorithms detect about 97 to 98% of attacks in unseen test traffic. "), run("Random Forest, KNN and MLP reach test ROC-AUC 0.969 to 0.975 and F1 0.823 to 0.829, all clearly better than the linear baseline (F1 0.773).")],
    [B("Random Forest is the recommended model. "), run("It had the best cross-validated F1 (0.936). On the test set it is within 0.005 F1 of the MLP. It trains in 3.5 seconds instead of the MLP's 58, scores about 480,000 flows per second, which is about 300 times faster than KNN, and shows which features drive its decisions.")],
    [B("The weakness is false alarms. "), run("About 25% of normal test flows are flagged as attacks (8,646 of 34,206 for Random Forest), so test F1 is about 0.11 lower than in cross-validation (0.82 vs 0.93).")],
    [B("The cause is a shift in the traffic, not the algorithm. "), run("90% of the false alarms are normal flows with source TTL 254. Only 19% of normal training flows have this value, but 39% of normal test flows do. A model is only as good as how well its training traffic matches the network it protects.")],
    [B("Naming the attack is much harder than detecting it. "), run("The 10-class model reaches 69.8% accuracy and macro F1 0.548. Generic and Reconnaissance attacks are recognised well, but DoS, Analysis and Backdoor are confused with Exploits, as the EDA predicted.")],
  ]),
  gap(),
);

// ---------- 2 practice ----------
children.push(
  H1("2. Lecture practice: Brazilian Malware dataset"),
  P("The two lecture notebooks, 05_models.ipynb and 06_evaluation.ipynb, were run on the provided brazilian-malware.csv: 50,181 Windows executable (PE) files, 29,065 labelled malware and 21,116 goodware. As in the lecture, each file is described by 21 numeric PE-header fields plus TF-IDF features (100 terms each) from its compiler identification, imported DLLs and imported functions, giving 321 features scaled to the range 0 to 1. The first half of the file (25,091 samples) is used for training and the second half (25,090) for testing."),
  H2("2.1 Adaptations needed to run the notebooks"),
  P("The original notebooks were left unchanged; practice copies were run instead (practice/05_models_practice.ipynb and practice/06_evaluation_practice.ipynb). Two libraries used in the lecture no longer install on current Python, so they were replaced with the closest equivalents:"),
  table([2700, 3400, 3538], ["Lecture code", "Problem on Python 3.14", "Replacement"], [
    ["scikit-multiflow (KNNAdwin, AdaptiveRandomForest, HoeffdingTree, DDM)", "Unmaintained since 2020; the package fails to build", "river 0.27, the successor project: KNN on a sliding window, ARF, Hoeffding Tree and DDM, run with the same test-then-train loop"],
    ["Keras Sequential MLP (200-100 ReLU, 10 epochs)", "No TensorFlow build for Python 3.14; predict_classes was removed", "scikit-learn MLPClassifier with the same layers, epochs, batch size and validation split"],
    ["All classifiers", "The lecture code printed only array shapes", "An accuracy printout was added after each model so the practice produces results"],
  ], { size: 17 }),
  gap(),
  H2("2.2 Results"),
  table([3300, 2400, 3938], ["Model (05 Models)", "Test accuracy", "Note"], [
    ["K-Nearest Neighbors (k = 3)", "0.8959", "Batch: trained once on the first half"],
    ["Random Forest (10 trees)", "0.8837", "Batch"],
    ["SVM (linear kernel)", "0.8765", "Batch"],
    ["MLP (200-100)", "0.9120", "Batch; validation accuracy 0.984 after 10 epochs"],
    ["KNN on a sliding window (stream)", "0.9522", "Predicts each test file, then learns from it"],
    ["Adaptive Random Forest (stream)", "0.9573", "Best result of the practice"],
    ["Hoeffding Tree + DDM drift detector", "0.9479", "51 drifts detected in the 25,090-file stream"],
    ["K-Means (k = 2) / DBSCAN", "ARI 0.132 / 1 cluster", "Unsupervised clusters barely match the labels"],
  ], { size: 18, bold: [5] }),
  gap(),
  ...pshot("05", 73, "Practice (05 Models): KNN on a sliding window predicts each test file, then learns from it, and reaches 95.2% accuracy.", 600),
  ...pshot("05", 84, "Practice (05 Models): the DDM detector finds 51 concept drifts in the test stream; the Hoeffding tree adapts to them and reaches 94.8% accuracy.", 600),
  P("The 06 Evaluation notebook trains a 10-tree Random Forest and evaluates it with the lecture's metrics. Accuracy is 0.8837, but the confusion matrix shows where the errors are: only 46 goodware files were flagged as malware (precision 0.997), while 2,872 malware files were missed (recall 0.841, F1 0.912). Raising the decision threshold to 0.7 increased precision to 0.998 but reduced recall to 0.735. This is the precision-recall trade-off shown in Figure 4. Ten-fold cross-validation on the training half gives a mean accuracy of 0.957, but the first fold scores only 0.734."),
  ...pshot("06", 29, "Practice (06 Evaluation): confusion matrix of the Random Forest. Rows are actual goodware/malware, columns are predictions.", 560),
  ...pshot("06", 42, "Practice (06 Evaluation): recall falls and precision rises as the decision threshold increases.", 470),
  P([B("What the practice teaches. "), run("The test half is newer and contains a different mix of files: 72% malware, against 44% in the training half. Models trained once (about 88 to 91%) lose accuracy on newer files. Streaming models that keep learning reach about 95%, and the drift detector finds 51 change points. Malware evolves, so a detector must be evaluated on later, unseen data and must be retrained. The same lesson appears in UNSW-NB15 below, where the official test partition differs from the training partition.")]),
);

// ---------- 3 data ----------
children.push(
  H1("3. UNSW-NB15 data and preprocessing"),
  H2("3.1 Official train and test partitions"),
  P("The dataset authors split UNSW-NB15 into a training partition and a testing partition drawn from different parts of the capture. The training partition is used for all learning, tuning and cross-validation. The test partition is used only once, for the final evaluation in Section 7, so it plays the role of future traffic. The test file (Mouwiya/UNSW-NB15-small on Hugging Face) is the official one: 82,332 rows, 45 columns in the same order, and the published class counts. The training file is byte-for-byte the one used in Assignment 2 (same SHA-256)."),
  P("The Assignment 2 cleaning rules were applied to both partitions: drop the row id, remove exact duplicate flows, rename the placeholder service \"-\" to \"none\", and drop one malformed training row (state = \"no\"). Neither partition has missing values. Only 940 test flows (1.7%) are identical to a training flow, too few to inflate the results."),
  table([1500, 1300, 1700, 1400, 1200, 1200, 1338], ["Partition", "Raw rows", "Duplicates removed", "Clean rows", "Normal", "Attack", "Attack share"], [
    ["Train", "175,341", "67,602", "107,739", "51,889", "55,850", "51.8%"],
    ["Test", "82,332", "26,387", "55,945", "34,206", "21,739", "38.9%"],
  ], { size: 18 }),
  gap(),
  ...shot(6, "Cleaning both partitions with the Assignment 2 rules."),
  P([run("The two partitions already differ in their class mix: attacks make up 51.8% of clean training flows but only 38.9% of clean test flows. Two connection states (ACC, CLO) appear only in the test set. Generic attacks are 3.9% of the training set but 6.5% of the test set. These differences between partitions become important in Section 9.")]),
  H2("3.2 Features and preprocessing pipeline"),
  P("The models use the 21 features selected in the Assignment 2 EDA: 18 numeric features that carry signal and are not near-duplicates of one another (pairs correlated above 0.95 were reduced to one feature), plus protocol, service and connection state. The binary target is label (1 = attack). The multi-class target is attack_cat."),
  P("All preprocessing is part of a scikit-learn Pipeline, so it is learned only from the data a model is trained on. In cross-validation it is refitted inside every fold, and the test set never influences it. This prevents data leakage, which would make the scores look better than they really are."),
  bullet([B("Numeric features: "), run("log1p transform, then standardisation. The EDA found byte, packet and load features with skewness above 30. After the log transform most features have skewness below 2 (Figure 6), which distance-based KNN and gradient-trained MLP need. Random Forest does not need this step and is not affected by it.")]),
  bullet([B("Categorical features: "), run("one-hot encoding. Protocols seen fewer than 100 times in training (most of the 133) are grouped into one \"infrequent\" column, and categories never seen in training (ACC, CLO) map to that column instead of causing an error. The result is 39 model inputs.")]),
  ...fig("01_preprocessing.png", "Effect of the preprocessing: sbytes before and after log1p + scaling, and the absolute skewness of every numeric feature before and after."),
);

// ---------- 4 selection ----------
children.push(
  H1("4. Algorithm selection"),
  P("The 05 Models lecture covers four classifiers: KNN, Random Forest, SVM and MLP. Three were chosen for UNSW-NB15 because of what the Assignment 2 EDA showed about the data. A logistic regression is added as a linear baseline, to show how much the non-linear models add, and a majority-class predictor gives the lowest possible reference."),
  table([2000, 4500, 3138], ["Algorithm", "Why it suits this problem", "Weak points to watch"], [
    ["Random Forest", "The strongest signals are thresholds (sttl = 31 always normal; dbytes = 0 mostly attack). Trees learn such cut-points directly, ignore skew and outliers, mix numeric and categorical inputs, and rank features, which helps analysts trust alerts.", "Can latch onto dataset artefacts such as TTL values"],
    ["K-Nearest Neighbors", "PCA showed that attack families form compact regions (5 components explain 90% of variance). KNN uses this locality with no assumption about the shape of the boundary.", "Slow to predict: compares each flow to all 107k training flows; sensitive to scaling"],
    ["Multi-Layer Perceptron", "Learns non-linear interactions (volume × direction × protocol) that single features miss; the neural-network family the lecture builds up to.", "Needs scaled inputs and tuning; hard to explain"],
    ["Logistic Regression (baseline)", "Linear decision boundary, fast, interpretable.", "Cannot model the threshold and interaction patterns"],
  ], { size: 17 }),
  gap(),
  P([B("Why not SVM? "), run("Training a kernel SVM takes time that grows between quadratically and cubically with the number of samples, which is impractical for 107,739 flows (the practice SVM on 25,000 samples already took 14 seconds with a linear kernel). A linear SVM would draw the same kind of boundary as the logistic baseline.")]),
  ...shot(12, "Baselines scored with 5-fold cross-validation on the training set. A majority-class guess reaches F1 0.683; logistic regression reaches 0.912."),
);

// ---------- 5 tuning ----------
children.push(
  H1("5. Hyperparameter optimisation"),
  P("Each algorithm was tuned with 3-fold stratified cross-validation, maximising F1 for the attack class. F1 balances detection rate against false alarms. Tuning used a stratified sample of 30,000 training flows, because a full search on 107,739 flows takes hours for KNN and MLP without changing the ranking. Random Forest and MLP used a randomised search (15 and 12 candidates); KNN used a full grid of 28 combinations. The best setting of each algorithm was then refitted on all training flows."),
  table([1700, 4600, 2300, 1038], ["Algorithm", "Search space", "Best setting", "CV F1"], [
    ["Random Forest", "trees 100/200/300; max depth none/15/25/35; min samples per leaf 1/2/4; features per split sqrt/0.3/0.5; class weight none/balanced", "100 trees, no depth limit, min leaf 4, 30% of features per split, no class weight", "0.930"],
    ["KNN", "k 1/3/5/9/15/25/41; uniform or distance weights; Manhattan or Euclidean distance", "k = 25, uniform weights, Manhattan distance", "0.924"],
    ["MLP", "hidden layers (64), (128), (128,64), (200,100), (256,128,64); L2 alpha 1e-5 to 1e-2; learning rate 0.001/0.003/0.01; batch 128/256", "3 layers (256,128,64), alpha 0.001, learning rate 0.003, batch 128, early stopping", "0.923"],
  ], { size: 17 }),
  gap(),
  ...shot(14, "Hyperparameter search: 55 candidate models, 165 fits, about 2.4 minutes on 12 CPU cores."),
  ...fig("02_tuning.png", "Tuning results. Left: KNN F1 rises with k up to about 25 and is best with Manhattan distance. Middle and right: CV F1 of every Random Forest and MLP candidate, with one standard deviation as error bars."),
  P("The search shows how sensitive each algorithm is to its settings. KNN improves steadily as k grows from 1 to 25: with more neighbours, single mislabelled or noisy flows matter less. Random Forest is robust: every candidate falls between 0.926 and 0.930. The MLP candidates span a similar range (0.919 to 0.923) but vary more from fold to fold (wider error bars), so its results are less stable."),
);

// ---------- 6 training / CV ----------
children.push(
  H1("6. Training and k-fold cross-validation"),
  P("The tuned models were trained on the full training set. Training time and prediction speed matter for an IDS, because it must keep up with live traffic. The 06 Evaluation lecture's k-fold cross-validation then estimates how stable each model is: 5 stratified folds over the 107,739 training flows."),
  table([2600, 1700, 2300, 3038], ["Model", "Training time", "Predicting 55,945 test flows", "Throughput"], [
    ["Logistic Regression", "5.1 s", "0.11 s", "≈ 518,000 flows/s"],
    ["Random Forest", "3.5 s", "0.12 s", "≈ 481,000 flows/s"],
    ["KNN", "0.1 s (stores the data)", "34.0 s", "≈ 1,650 flows/s"],
    ["MLP", "58.2 s", "0.21 s", "≈ 263,000 flows/s"],
  ], { size: 18, bold: [1] }),
  gap(),
  table([2300, 1460, 1460, 1460, 1460, 1498], ["Model (5-fold CV)", "Accuracy", "Precision", "Recall (DR)", "F1", "ROC-AUC"], [
    ["Logistic Regression", "0.904 ± 0.002", "0.871 ± 0.001", "0.957 ± 0.004", "0.912 ± 0.002", "0.970 ± 0.001"],
    ["Random Forest", "0.932 ± 0.001", "0.919 ± 0.001", "0.953 ± 0.003", "0.936 ± 0.001", "0.986 ± 0.001"],
    ["KNN", "0.924 ± 0.001", "0.917 ± 0.003", "0.939 ± 0.003", "0.928 ± 0.001", "0.983 ± 0.001"],
    ["MLP", "0.922 ± 0.002", "0.908 ± 0.006", "0.945 ± 0.010", "0.926 ± 0.002", "0.983 ± 0.001"],
  ], { size: 17, bold: [1] }),
  gap(),
  ...fig("03_cv_boxplot.png", "5-fold cross-validation F1 and ROC-AUC of each model on the training set (one dot per fold).", 600),
  P("In cross-validation, Random Forest is best on every metric except recall and has the smallest spread between folds. Its F1 of 0.936 is 0.024 above the baseline. All folds agree closely (standard deviations of 0.001 to 0.002), so the ranking is not due to chance. KNN is the weakest operationally: it learns instantly but is about 300 times slower than Random Forest at prediction, because it compares every flow with all 107,739 stored flows. At about 1,650 flows per second it could not keep up with a busy network link."),
);

// ---------- 7 test ----------
children.push(
  H1("7. Evaluation on the official test set"),
  P("The final evaluation uses the 55,945 clean test flows, which no model has seen. All metrics treat attack as the positive class."),
  table([2300, 1050, 1050, 1150, 1000, 1000, 1050, 1038], ["Model", "Accuracy", "Precision", "Recall (DR)", "F1", "FPR", "ROC-AUC", "PR-AUC"], [
    ["Logistic Regression", "0.775", "0.637", "0.983", "0.773", "0.357", "0.943", "0.915"],
    ["Random Forest", "0.837", "0.711", "0.979", "0.824", "0.253", "0.974", "0.963"],
    ["KNN", "0.838", "0.716", "0.967", "0.823", "0.244", "0.969", "0.948"],
    ["MLP", "0.842", "0.717", "0.983", "0.829", "0.247", "0.975", "0.962"],
  ], { size: 17, bold: [1] }),
  gap(),
  ...shot(22, "Test-set metrics. The last two columns compare the test F1 with the cross-validated F1."),
  ...fig("04_confusion_matrices.png", "Confusion matrices on the test set (counts and row percentages)."),
  ...fig("05_roc_pr.png", "ROC and precision-recall curves of the four models on the test set."),
  P("The three selected algorithms are close to each other and clearly better than the linear baseline. Logistic regression raises an alert for 36% of normal flows. The non-linear models cut that to about 25% while keeping the detection rate near 98%. The MLP has the best test F1 (0.829) and ROC-AUC (0.975), with Random Forest within 0.005 F1 and 0.001 AUC. The differences between the three are smaller than their differences from the baseline."),
  P([B("The gap between cross-validation and test. "), run("Every model loses about 0.10 to 0.14 F1 between cross-validation (0.91 to 0.94) and the test set (0.77 to 0.83). Recall stays at 97 to 98%, but precision falls from about 0.92 to about 0.71. The models still catch the attacks; what increases is false alarms. A ROC-AUC of 0.97 means the models still rank attacks above normal flows almost all the time. What fails is the 0.5 cut-off, which sits in the wrong place for this test traffic. Sections 8 and 9 examine why.")]),
);

// ---------- 8 threshold ----------
children.push(
  H1("8. Decision threshold"),
  P("The 06 Evaluation lecture showed that the 0.5 probability cut-off is a choice. Raising it trades recall for precision. To choose the cut-off fairly, the threshold that maximises F1 was found on the out-of-fold cross-validation probabilities of the training set, and then applied unchanged to the test set. Choosing it on the test set itself would be cheating."),
  ...fig("06_threshold.png", "Precision, recall, F1 and false-positive rate of the Random Forest as the threshold varies: out-of-fold on the training set (left) and on the test set (right). The grey line marks the threshold chosen on the training data (0.5)."),
  table([3600, 1200, 1200, 1300, 1100, 1238], ["Model and threshold", "Accuracy", "Precision", "Recall (DR)", "F1", "FPR"], [
    ["Random Forest @ 0.50 (CV-tuned = default)", "0.837", "0.711", "0.979", "0.824", "0.253"],
    ["KNN @ 0.50", "0.838", "0.716", "0.967", "0.823", "0.244"],
    ["KNN @ 0.40 (CV-tuned)", "0.811", "0.677", "0.981", "0.801", "0.297"],
    ["MLP @ 0.50", "0.842", "0.717", "0.983", "0.829", "0.247"],
    ["MLP @ 0.45 (CV-tuned)", "0.821", "0.688", "0.988", "0.811", "0.286"],
    ["Logistic Regression @ 0.275 (CV-tuned)", "0.748", "0.607", "0.998", "0.755", "0.411"],
  ], { size: 17 }),
  gap(),
  P("For Random Forest, the best threshold on the training data is the default 0.5. For the other models, tuning on the training data moved the threshold down. This made results on the test set worse, because the training set has more attacks (52%) than the test set (39%), and a lower cut-off produces more alerts. The right-hand panel of Figure 14 shows that on the test traffic a higher threshold would have helped: around 0.8, F1 would be close to 0.88 and the FPR about 7%, at the cost of recall falling to about 88%. That threshold could only be seen after looking at the test set, so it is not used for the reported results. A cut-off is only valid for traffic like the traffic it was chosen on, so in practice it should be set on recent traffic from the network being protected."),
);

// ---------- 9 interpretation ----------
children.push(
  H1("9. Interpreting the results"),
  H2("9.1 What the Random Forest relies on"),
  ...fig("07_feature_importance.png", "Random Forest feature importance: impurity importance from training (left) and permutation importance, the F1 drop on the test set when a feature is shuffled (right)."),
  P("Both views agree with the EDA. Source TTL (sttl) is the most important feature: it accounts for 21% of impurity importance, and shuffling it costs 0.065 test F1, the largest drop of any feature. Next come ct_state_ttl, the response load dload, the TCP round-trip time tcprtt, and the connection features ct_dst_src_ltm and dmean, which describe how much data comes back and how often the same host pair connects. These are the signals Assignment 2 identified: attacks are one-sided (no or little reply) and repetitive. Packet and byte counts on their own matter much less."),
  H2("9.2 Why normal traffic triggers false alarms"),
  P("Grouping the Random Forest's 8,646 false alarms on normal test flows by source TTL explains most of the gap between cross-validation and test:"),
  ...shot(34, "False positives on normal test flows. Left chart: share of normal flows with each source TTL in the training and test partitions. Right chart and table: false-positive rate by TTL and connection state, for the full Random Forest and the version without TTL features."),
  bullet([B("sttl = 254 accounts for 90% of all false alarms. "), run("Only 19.2% of normal training flows have this TTL, so the model learned that 254 usually means attack. In the test partition, 39.2% of normal flows have it, and 58% of them are flagged.")]),
  bullet([B("sttl = 31 is never flagged. "), run("It makes up 75% of normal training flows but only 49% of normal test flows. The test set therefore has much less of the traffic the model finds easy and much more of the traffic it finds suspicious.")]),
  bullet([B("Connection state INT (no reply from the destination) "), run("covers 27% of false alarms, with an FPR of 75% for that state. INT normal flows are 9.1% of normal test traffic but 5.3% of normal training traffic.")]),
  P([B("Dropping the TTL features does not fix it. "), run("Retrained without sttl, dttl and ct_state_ttl, the Random Forest scores almost the same (F1 0.822 instead of 0.824, FPR 0.255 instead of 0.253), and it still flags 58.5% of the normal flows with TTL 254, against 58.2% before. The TTL is not a lone shortcut. These normal flows really do look like the attack traffic in other features too: they come from the same traffic generator, get no reply, and are short and repetitive. The model works as designed. The normal traffic in the test partition simply contains much more of a pattern that was rare in the training partition. This is a distribution shift between datasets, the same problem the malware practice showed over time.")]),
  H2("9.3 Detection rate per attack family"),
  ...fig("08_family_detection.png", "Share of each test category flagged as attack. For Normal this is the false-positive rate; for the attack families it is the detection rate.", 560),
  P("Detection is consistently high: 8 of the 9 attack families are detected at 98% or more by all three selected models, including the rare Worms (44 of 44), Backdoor and Shellcode. The exception is Fuzzers: Random Forest catches 91.6% and KNN 87.0%. Fuzzing sends malformed but otherwise ordinary-looking traffic, which the EDA showed overlaps with normal flows. The difficulty is not missing attacks but raising too many alerts on normal traffic."),
  H2("9.4 Multi-class model: naming the attack family"),
  P("A second Random Forest with the same settings, but balanced class weights to counter the imbalance (19,844 Exploits against 127 Worms), was trained to predict the attack family directly."),
  ...shot(36, "Multi-class Random Forest: per-class precision, recall and F1 on the test set."),
  ...fig("09_multiclass_cm.png", "Row-normalised confusion matrix of the multi-class Random Forest on the test set.", 560),
  P("The multi-class model reaches 69.8% accuracy, macro F1 0.548 and weighted F1 0.747, much lower than binary detection. Generic (F1 0.928), Reconnaissance (0.834) and Exploits (0.791) are recognised well. DoS is mostly predicted as Exploits (recall 0.324). Analysis and Backdoor are found only about half the time or less (recall 0.37 and 0.51), and most flows predicted as those classes are wrong (precision 0.07 and 0.11). This matches the EDA, where PCA and the attack-family profiles showed Exploits, DoS, Analysis and Backdoor overlapping heavily: with flow statistics alone, these families are hard to tell apart. Balanced class weights raise recall on the rare classes (Shellcode 0.93, Worms 0.86) but pull 33% of normal flows into attack classes. In practice, the binary detector should raise the alert, and a family classifier should only suggest a label for the analyst."),
);

// ---------- 10 discussion ----------
children.push(
  H1("10. Discussion: which model to deploy"),
  table([2000, 2500, 2500, 2638], ["Criterion", "Random Forest", "KNN", "MLP"], [
    ["Cross-validated F1", "0.936 (best)", "0.928", "0.926"],
    ["Test F1 / ROC-AUC", "0.824 / 0.974", "0.823 / 0.969", "0.829 / 0.975 (best)"],
    ["Detection rate / FPR (test)", "97.9% / 25.3%", "96.7% / 24.4%", "98.3% / 24.7%"],
    ["Training time", "3.5 s", "0.1 s", "58.2 s"],
    ["Prediction speed", "≈ 481,000 flows/s", "≈ 1,650 flows/s", "≈ 263,000 flows/s"],
    ["Explainability", "Feature importance, inspectable trees", "Can show nearest similar flows", "Black box"],
    ["Stability", "All candidates within 0.004 F1; smallest fold spread", "Poor with small k (F1 0.905 at k = 1)", "Largest fold-to-fold spread"],
  ], { size: 17 }),
  gap(),
  P([B("Recommendation: Random Forest. "), run("It was selected by cross-validation, before the test set was seen, and it stayed within 0.005 F1 of the best test model. It is the fastest to train and predict, the most stable across settings and folds, and the only one of the three that explains its decisions, which an analyst needs before acting on an alert. KNN's prediction cost rules it out for live traffic. The MLP's small edge on the test set (0.005 F1) does not justify 17 times longer training and the loss of explainability.")]),
  P([B("Implications for a real IDS. "), run("A detection rate of 98% is good, but a false-positive rate of 25% would be unusable on a real network: 8,646 false alarms for 21,739 attacks in the test set alone. The results point to what must be done before deployment:")]),
  numbered([B("Train on the network the IDS will protect. "), run("The errors come from normal traffic that was rare in training. Adding normal traffic from the target network to the training data addresses the cause directly.")]),
  numbered([B("Keep learning. "), run("The malware practice showed streaming models (Adaptive Random Forest, drift detection) reaching about 95% where static models stalled at 88%. Periodic retraining or a drift detector should be part of the design.")]),
  numbered([B("Set the alert threshold on recent local traffic "), run("and pick it from an acceptable false-alarm budget, not a fixed 0.5. The high ROC-AUC (0.974) shows the ranking is good enough for this to work.")]),
  numbered([B("Use two stages. "), run("A binary detector raises the alert, and a family classifier only suggests the type, because families such as DoS and Exploits cannot be reliably separated from flow statistics.")]),
  numbered([B("Evaluate honestly. "), run("Without de-duplication and a separate test partition, the scores would have stayed at the cross-validation level of about 0.93 and hidden the false-alarm problem.")]),
);

// ---------- 11 conclusion ----------
children.push(
  H1("11. Conclusion"),
  P("Building on the Assignment 2 EDA, three machine-learning algorithms from the lecture were selected for intrusion detection on UNSW-NB15, each for a reason found in the data: Random Forest for threshold-like signals, KNN for the compact attack regions, and MLP for non-linear interactions. They were trained in leakage-free pipelines, tuned by cross-validation, and evaluated on the official test partition. All three detect about 97 to 98% of attacks and clearly beat a linear baseline. Random Forest is the best overall choice: best in cross-validation, nearly best on the test set, the fastest, and interpretable."),
  P("The most useful result is the error analysis. The fall from F1 0.93 in cross-validation to 0.82 on the test set is not a modelling failure. It comes from a shift in the normal traffic: normal flows with a TTL pattern that was rare in training make up 90% of the false alarms. Together with the concept drift seen in the malware practice, this shows the central lesson of machine learning for security: a model reflects the traffic it was trained on, so it must be validated on separate data, explained, and kept up to date with the network it protects."),
);

// ---------- appendix ----------
children.push(
  H1("Appendix A. Code repository and reproduction"),
  P([run("All code, the executed notebooks (also as HTML, readable in a browser without Python), the figures, the screenshots and the result tables are published at "), B("https://github.com/TesfamichaelA-code/unsw-nb15-ml-ids"), run(". The table lists what the repository contains.")]),
  table([4300, 5338], ["Path in the repository", "Contents"], [
    ["unsw_nb15_ml.ipynb / .html", "Executed UNSW-NB15 machine-learning notebook (all code and outputs)"],
    ["build_notebook.py", "Script that generates the notebook"],
    ["practice/05_models_practice.ipynb / .html", "Lecture notebook 05 run on brazilian-malware.csv"],
    ["practice/06_evaluation_practice.ipynb / .html", "Lecture notebook 06 run on brazilian-malware.csv"],
    ["practice/build_practice.py", "Script that makes the practice copies from the lecture notebooks"],
    ["data/raw/UNSW_NB15_training-set.csv", "Official training partition, SHA-256 bec7dd5e…0648fa"],
    ["data/raw/UNSW_NB15_testing-set.csv", "Official testing partition, SHA-256 734fe664…c0a559"],
    ["results/", "Test metrics, CV metrics, best hyperparameters, per-family detection, TTL ablation, multi-class report (CSV/JSON)"],
    ["figures/, screenshots/", "All charts and notebook cell screenshots used in this report"],
    ["UNSW-NB15_ML_Report.pdf, report/", "This report and the script that builds it"],
  ], { size: 18 }),
  gap(),
  P([run("To reproduce: "), C("pip install -r requirements.txt"), run(", then "), C("python build_notebook.py"), run(" and "), C("jupyter nbconvert --to notebook --execute --inplace unsw_nb15_ml.ipynb"), run(" (about 8 minutes on 12 CPU cores). All random seeds are fixed (42), so the metrics in this report are reproduced exactly; only timings vary with the machine.")]),
);

const doc = new Document({
  creator: "Tesfamichael Abebe",
  title: "Machine Learning for Network Intrusion Detection on UNSW-NB15",
  styles: {
    default: { document: { run: { font: FONT, size: 22, color: INK } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 32, bold: true, color: ACCENT }, paragraph: { spacing: { before: 360, after: 160 }, keepNext: true, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { font: FONT, size: 26, bold: true, color: INK }, paragraph: { spacing: { before: 260, after: 100 }, keepNext: true, outlineLevel: 1 } },
    ],
  },
  numbering: { config: [
    { reference: "bul", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 270 } } } }] },
    { reference: "num", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 300 } } } }] },
  ] },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } },
    headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [run("ML for intrusion detection on UNSW-NB15 · Assignment 3", { size: 16, color: "9CA3AF" })] })] }) },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
      children: [run("Page ", { size: 16, color: "9CA3AF" }), new TextRun({ children: [PageNumber.CURRENT], size: 16, color: "9CA3AF", font: FONT })] })] }) },
    children,
  }],
});

const out = path.join(ROOT, "UNSW-NB15_ML_Report.docx");
Packer.toBuffer(doc).then((buf) => { fs.writeFileSync(out, buf); console.log("wrote", out, `(${figNo} figures)`); });
