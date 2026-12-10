/**
 * Local Node.js / Express Entry Point for TextToWorld AI
 */
require('dotenv').config();
const { createApp } = require('./backend/app');

const PORT = Number(process.env.PORT) || 3000;
const app = createApp();

app.listen(PORT, () => {
  console.log(`TextToWorld AI server running on http://localhost:${PORT}`);
});
