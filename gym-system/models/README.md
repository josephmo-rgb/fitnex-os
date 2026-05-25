
# Modelos Face ID

Coloca aquí los modelos de `face-api.js` para reconocimiento facial.

Se esperan, como mínimo:
- `tiny_face_detector_model-weights_manifest.json` y archivos binarios
- `face_landmark_68_model-weights_manifest.json` y archivos binarios
- `face_recognition_model-weights_manifest.json` y archivos binarios

El frontend también puede intentar cargar los modelos desde la ruta pública configurada en `js/face-id.js`, pero para una instalación local se recomienda alojarlos en este directorio.
