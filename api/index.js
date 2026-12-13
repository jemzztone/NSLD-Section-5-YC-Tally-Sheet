import { createApp } from '../server/src/app.js';

// Vercel Serverless Function entrypoint for /api/*
const app = createApp();
export default app;
