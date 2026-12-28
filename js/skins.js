// Samme fem skins som i Himmelur: navn, tekst og fargeprøver er like. Fargene ellers står i css/skins.css.
// Kartet og markørene er like i alle skins.
export const SKINS = [
  { id: 'dark', navn: 'Mørk', txt: 'Rolig og mørk', tema: '#161D2C', bak: '#0E1320', sol: '#F0A23C', mane: '#A9B7E0' },
  { id: 'himmel', navn: 'Himmel', txt: 'Blå himmel og lette skyer', tema: '#8ECBF6', bak: 'linear-gradient(#8ECBF6,#EEF7FD)', sol: '#9E4A00', mane: '#2F4FA3' },
  { id: 'light', navn: 'Lys', txt: 'Rolig og lys', tema: '#F9FAFC', bak: '#ECEFF4', sol: '#A65A10', mane: '#4F5F92' },
  { id: 'solnedgang', navn: 'Solnedgang', txt: 'Skumring i plomme og rosa', tema: '#211238', bak: 'linear-gradient(#140D2B,#6E2A50)', sol: '#FFB04D', mane: '#CDBBFF' },
  { id: 'rainbow', navn: 'Rainbow', txt: 'Tulletema: regnbue og Comic Sans', tema: '#FFC2E2', bak: 'linear-gradient(135deg,#ffc2e2,#ffd6a8,#fff6b0,#c4ffd9,#bdeeff,#d6c8ff)', sol: '#B04800', mane: '#C4136F' },
];
export const finnSkin = (id) => SKINS.find((s) => s.id === id) || SKINS[2];
