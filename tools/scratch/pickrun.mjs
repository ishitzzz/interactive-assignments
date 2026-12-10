process.env.IA_DATA_DIR = '/tmp/picdata2';
const { findPicture, recordPath, pathReport } = await import('/home/sandbox/ia/lib/pictures.js');
const cases = [
  ['Evaporation and condensation', 'Water Cycle'],
  ['Chlorophyll and light', 'Photosynthesis'],
  ['Rayleigh scattering', 'Why the Sky is Blue'],
  ['Equivalent fractions', 'Equivalent Fractions'],
  ['How plants make food', 'Photosynthesis'],
];
for (const [concept, topic] of cases) {
  const r = await findPicture(concept, 'English', '', topic);
  if (r) {
    recordPath(concept, 'English', 'image', 'auto pick, pending eye check', { topic, title: r.title, licence: r.licence, file: r.file });
    console.log('PICK |', concept, '|', topic, '|', r.title, '|', r.licence, '|', r.file, '| rejected', r.rejected.length);
  } else {
    recordPath(concept, 'English', 'none', 'no candidate passed the filters', { topic });
    console.log('NONE |', concept, '|', topic);
  }
}
console.log(JSON.stringify(pathReport().counts));
