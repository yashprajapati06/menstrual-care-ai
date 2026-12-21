# Local PCOS research experiment

## Dataset evidence

| Role | Original release | License shown by the Kaggle API | Target checked in the downloaded file |
|---|---|---|---|
| Development and internal holdout | [Prasoon Kottarathil, Polycystic ovary syndrome (PCOS), v3](https://www.kaggle.com/datasets/prasoonkottarathil/polycystic-ovary-syndrome-pcos/versions/3) | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) | `PCOS (Y/N)`, 177 positive and 364 negative. [JMIR](https://formative.jmir.org/2022/3/e29967/) describes diagnosis status in its cleaned subset. The original diagnoses were not independently adjudicated for this project. |
| External test only | [Sahil Koli, PCOS 2023 Dataset, v1](https://www.kaggle.com/datasets/sahilkoli04/pcos2023/versions/1) | [CC0 Public Domain](https://creativecommons.org/publicdomain/zero/1.0/) | `Have you been diagnosed with PCOS/PCOD?`, 102 yes and 363 no. The uploader describes Google Forms collection. Clinical verification of individual responses was unavailable. |

The Kerala file is used in a noncommercial local research experiment with attribution. Review the license before reusing the data or derivatives in a commercial product. The external dataset is a separate collection with a different label process. Cross-cohort identity checks were unavailable. The survey contains one fully duplicated row, which is retained so the primary report describes all 465 published responses.

## Reproduce on Windows

1. Download the two versions from Kaggle. Place `PCOS_data_without_infertility.xlsx` in `ml/data/kerala` and `CLEAN- PCOS SURVEY SPREADSHEET.csv` in `ml/data/pcos2023`.
2. From the repository root, run these commands using the local Python environment.

```powershell
& .venv/Scripts/python.exe -m pip install -r ml/requirements.txt
& .venv/Scripts/python.exe ml/pcos.py train
& .venv/Scripts/python.exe ml/pcos.py external-test
```

The training command reads only Kerala. It holds out 109 rows and uses five-fold cross-validation on the other 432 to compare Logistic Regression and Random Forest against a majority baseline. Missing values are filled within each training fold. The selected model is saved before the second command opens the survey. The second command only scores the frozen artifact.

The model uses period irregularity, reported weight gain, excess hair growth, skin darkening, hair loss and acne. The two regularity encodings are mapped explicitly. One invalid Kerala regularity value is treated as missing. The script checks Kerala patient identifiers for uniqueness without using them as predictors. Lab and ultrasound measurements, ambiguous cycle length, and journal records are excluded from the feature set.

Reports and the model are written to `ml/results/`, which Git ignores along with raw data. The reports include source file hashes, class counts and evaluation metrics. Load only the joblib artifact produced locally by the training command.

Training and external testing run offline using the commands above. The experiment is independent of the journal app.
