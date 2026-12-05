// Assemble les fichiers de src/ (dans l'ordre de leur numéro) en un seul app.js pour le navigateur.
// Usage : node build.cjs        (à lancer après chaque modification de src/)
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, 'src');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort();
const out = files.map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('');
fs.writeFileSync(path.join(__dirname, 'app.js'), out);
console.log(`app.js : ${files.length} fichiers assemblés`);
