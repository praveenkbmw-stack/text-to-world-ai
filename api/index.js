/**
 * Vercel Serverless Entry Point for /api/* routes
 */
const { createApp } = require('../backend/app');

const app = createApp();

module.exports = app;
