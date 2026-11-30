# Alzheimer-s-MRI-Classification
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE) <br></br>
A deep learning project that classifies brain MRI scans by dementia status and severity using convolutional neural networks (CNNs) built in TensorFlow. This project covers image preprocessing, data augmentation, model comparison, Grad-CAM interpretability, and error analysis.

## Project Objective
The goal of this project is to train CNNs that can identify signs of Alzheimer's-related dementia from axial brain MRI slices, and to understand *what* in the image the models are using to make their predictions.
- Can a relatively small CNN reliably distinguish demented from non-demented brain MRIs?
- Do augmentation and cropping away the background improve how well the model generalizes?
- Which regions of the brain does the model focus on, and does that focus make anatomical sense?
- Can the model go beyond a yes/no answer and predict the *severity* of dementia?

Because this is framed as a screening problem, I paid particular attention to **Demented recall**: a missed dementia case (false negative) is a more costly mistake than a false alarm.

## Data Source
- **Alzheimer Brain MRI Dataset**: [Published on Kaggle](https://doi.org/10.34740/KAGGLE/DS/10911253) by Mohibur Rahman Rifat. It contains 128×128 brain MRI images, already split into train, validation and test sets, and labeled into three classes:

| Split | Images | Non_Demented | Very_Mild_Demented | Mild_Demented |
|---|---|---|---|---|
| Train | 4,435 | 2,240 | 1,568 | 627 |
| Validation | 950 | 480 | 336 | 134 |
| Test | 951 | 480 | 336 | 135 |

The dataset does not include patient identifiers, so I could not verify that the same patient never appears in more than one split.

## Methods & Tools
- **Languages**: Python (TensorFlow/Keras, NumPy, pandas, matplotlib, scikit-learn, SciPy, Pillow).
- **Notebook**: Jupyter Notebook (`Alzheimer's MRI Classification.ipynb`).
- **Techniques**:
  - Image loading and exploration (image sizes, class balance, pixel intensity distribution).
  - Relabeling the three classes into a balanced binary problem (Non-Demented vs. Demented).
  - CNN design and training with early stopping and learning-rate scheduling.
  - Data augmentation (random rotation).
  - Automatic cropping of each image to the brain's bounding box to remove background.
  - Grad-CAM heatmaps, with receptive-field calculations to align them precisely to the input image.
  - Evaluation with classification reports and confusion matrices.

## Models
All models share the same backbone: three Conv2D + MaxPooling blocks (32, 64 and 128 filters), followed by a 128-unit dense layer with dropout and a softmax output.

| Model | Task | Changes from previous | Validation accuracy | Demented recall |
|---|---|---|---|---|
| Baseline CNN | Binary | — (10 epochs) | 96.4% | 0.962 |
| Augmented CNN | Binary | Random rotation, early stopping, up to 40 epochs | **97.4%** | **0.977** |
| Cropped CNN | Binary | Images cropped to the brain | 95.1% | 0.940 |
| Severity CNN | 3-class | Cropped + augmented, dropout 0.5, learning-rate reduction | 95.5% | — |

The **Severity CNN** was then evaluated once on the held-out **test set: 94.5% accuracy**.

## Key Features
- Compares four CNN variants on the same validation set, so each change can be judged on its own.
- Simplifies the problem to a balanced binary task before moving on to the harder severity task.
- Uses Grad-CAM to show which regions of each scan drove the prediction, for both correct and incorrect predictions.
- Saves every trained model's metrics, confusion matrix and training history to `results/` as JSON.
- Fixes random seeds so re-running the notebook gives repeatable results.

## How to Use
1. Clone the repository.
2. Download the [dataset](https://doi.org/10.34740/KAGGLE/DS/10911253) and place the splits in the project folder so the class folders sit at `train/train/`, `val/val/` and `test/test/` (each containing `Mild_Demented/`, `Non_Demented/` and `Very_Mild_Demented/`).
3. Install the dependencies:
   ```
   pip install tensorflow numpy pandas matplotlib scikit-learn scipy pillow ipykernel
   ```
4. Open `Alzheimer's MRI Classification.ipynb` in Jupyter or VS Code.
5. Run all cells to train the models and reproduce the results. Trained models are written to `models/` (not committed, since each is about 40 MB), metrics to `results/`, and figures to `Images/`.

## Web Report
The findings are also published as an interactive web report: **[christophermpalmer.com/datascience/alzheimersmri](https://christophermpalmer.com/datascience/alzheimersmri/)**.

- `index.html`, `report.css` and `report.js` are the page. It uses the shared theme from christophermpalmer.com and draws its charts as SVG, with no libraries.
- The charts read the notebook's saved results in `results/` directly, and the figures come from `Images/`, so re-running the notebook updates the report too.
- To preview it locally, serve the folder (`python -m http.server 8080`) and open <http://localhost:8080/>.
- Pushing to `main` redeploys the portfolio (`.github/workflows/portfolio-update.yml`), so the hosted copy stays in sync.

## Example Visualizations
1. Sample MRI slices from the training set.
![Sample MRIs](Images/sample_mris.png)
2. Grad-CAM overlays for correct predictions from the severity model. The highlighted regions show where the model found the most evidence for its prediction.
![Grad-CAM Severity](Images/gradcam_severity_correct.png)
3. Confusion matrix for the severity model on the held-out test set.
![Severity Test Confusion Matrix](Images/severity_test_confusion_matrix.png)
4. Learning curves for the severity model.
![Severity Learning Curves](Images/severity_learning_curves.png)

## Results (Summary)
The CNNs performed very well. The baseline binary model reached 96.4% validation accuracy after only 10 epochs, and it was still improving when training stopped. Adding random rotation and training for longer raised accuracy to 97.4%, and more importantly raised Demented recall from 0.962 to 0.977, cutting missed dementia cases from 18 to 11 while also slightly reducing false positives.

Cropping the images to the brain did not improve accuracy (95.1%), but the Grad-CAM overlays from the cropped models were more focused. For correct Demented predictions, they consistently highlight the lateral ventricles, which are visibly enlarged in those scans. That fits what is known about Alzheimer's disease, where brain atrophy enlarges the ventricles. Non-Demented predictions, by contrast, mostly produce little or no highlighted region.

The severity model reached 95.5% validation accuracy and 94.5% test accuracy across all three classes. The similar validation and test results suggest it generalizes rather than overfitting. Most of its errors were between *adjacent* severity levels (for example, Very Mild vs. Non-Demented), which is reasonable given how subtle the early changes are. It almost never confused the two extremes: only 2 of the 135 Mild Demented test images were predicted Non-Demented.

These results come from a single curated dataset without patient identifiers, so they should not be read as clinical performance.

## Potential Next Steps
- Obtain data with patient identifiers to build patient-level splits and rule out leakage.
- Compare against transfer learning from pretrained networks (e.g. ResNet, EfficientNet).
- Address the class imbalance in the severity task with class weights or oversampling of Mild_Demented.
- Evaluate on an external MRI dataset to test generalization across scanners and sites.

## License
This project is provided for educational and research purposes. See the LICENSE file for details.
