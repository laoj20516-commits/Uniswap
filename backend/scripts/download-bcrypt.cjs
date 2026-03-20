const https = require('https');
const fs = require('fs');
const path = require('path');
const dest = path.join(__dirname, '../src/public/bcrypt.min.js');
const url = 'https://cdn.jsdelivr.net/npm/bcryptjs@2.4.3/dist/bcrypt.min.js';

https.get(url, res => {
  if (res.statusCode !== 200) {
    console.error('Download failed:', res.statusCode);
    return;
  }
  const file = fs.createWriteStream(dest);
  res.pipe(file);
  file.on('finish', () => {
    file.close();
    console.log('bcrypt.min.js downloaded to', dest);
  });
}).on('error', err => {
  console.error('Error:', err.message);
});
