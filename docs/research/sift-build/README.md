# Feature sift page build

Regenerates `../2026-12-13-feature-sift.html` from the survey and the workflow spec:

```sh
python3 -I docs/research/sift-build/build_sift.py \
  docs/research/2026-12-13-learning-tools-feature-survey.md \
  docs/superpowers/specs/2026-12-13-study-system-workflow.md \
  docs/research/sift-build/template.html \
  docs/research/2026-12-13-feature-sift.html
```

Hand-written parts are not derived from the survey and must be edited separately: the X1–X16 one-line summaries and the few manual dependencies in `build_sift.py`, and the loop panels and teacher-turn chart in `template.html`.
