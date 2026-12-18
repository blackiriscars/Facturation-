# Browser dependencies

These files are served with the invoice page so document analysis needs no third-party service. All come from the npm distributions below. The adjacent notices apply. Only the export bundle loads before the import is requested.

- export — html2pdf.js 0.10.1, dist/html2pdf.bundle.min.js, byte-identical to the previous cdnjs file.
- pdf — pdfjs-dist 5.4.624, legacy/build/pdf.min.mjs and pdf.worker.min.mjs served as .js for static hosts, plus standard_fonts and wasm.
- ocr — tesseract.js 7.0.0, dist/tesseract.esm.min.js served as tesseract.min.js, and dist/worker.min.js. tesseract.js-core 7.0.0 LSTM browser cores for portable, SIMD and relaxed SIMD WebAssembly.
- ocr — @tesseract.js-data/fra, eng and ara 1.0.0, 4.0.0_best_int versions of the Apache 2.0 Tesseract language data. See https://github.com/tesseract-ocr/tessdata_fast and LICENSE-core.
- zip — fflate 0.8.2 browser ES module for monthly Excel files.
