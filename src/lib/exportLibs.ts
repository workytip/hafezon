// The image/PDF export libraries are large (~600 KB): load them only when the user exports,
// so they are not part of the first page load.
export const loadHtml2Canvas = () => import('html2canvas').then(m => m.default);
export const loadJsPDF = () => import('jspdf').then(m => m.jsPDF);
