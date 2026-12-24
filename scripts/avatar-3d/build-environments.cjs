// Use the same procedural lighting for the production gallery and the review.
const path = require('node:path');
const { environment } = require('./studio/light.cjs');

environment(path.resolve(__dirname, '../../src/images/avatar/3d'));
