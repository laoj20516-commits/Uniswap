const express = require('express');
const setupMiddlewares = require('./index');
const app = express();
setupMiddlewares(app);
// 修改端口为5001，避免与前端3000端口冲突
const PORT = 5001;
app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
