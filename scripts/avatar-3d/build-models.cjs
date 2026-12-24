// Generate the selected derivatives in manifest order, straight from the
// same procedural sources as the review. No review files are required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const stages = require('../../src/data/avatarVersions.json');
const directions = require('./directions.json');
const { sets } = require('./studio/looks.cjs');
const { encodeModel } = require('./studio/export.cjs');

async function build() {
  const byName = new Map(Object.entries(sets).map(([key, look]) => [look.name, key]));
  assert.equal(byName.size, Object.keys(sets).length, 'Studio direction names must be unique');
  assert.deepEqual(
    Object.keys(directions).sort(),
    stages.map(({ id }) => id).sort(),
    'Select exactly one 3D direction per manifest ID',
  );
  const selected = stages.map(({ id }) => {
    const key = byName.get(directions[id]);
    assert(key, 'Unknown 3D direction for ' + id);
    return key;
  });

  // Finish encoding and validating the whole lineup before replacing a model.
  const models = [];
  for (const [index, set] of selected.entries()) models.push(await encodeModel(index, set));
  const directory = path.resolve(__dirname, '../../src/images/avatar/3d');
  fs.mkdirSync(directory, { recursive: true });
  const inventory = [];
  for (const { data, info, animationNames } of models) {
    fs.writeFileSync(path.join(directory, info.file), data);
    // The production inventory lists clip names. Review reports use a count.
    inventory.push({ ...info, animations: animationNames });
  }
  fs.writeFileSync(path.join(__dirname, 'inventory.json'), JSON.stringify(inventory, null, 2) + '\n');
}

build().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
