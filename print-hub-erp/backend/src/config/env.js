import 'dotenv/config';
import { readStorageConfig } from './storage-config.js';
import { readAuthConfig } from './auth-config.js';

export const env = {
    ...readAuthConfig(process.env),
    PORT: Number(process.env.PORT || 5000),
    NODE_ENV: process.env.NODE_ENV || 'development',
    DATABASE_URL: process.env.DATABASE_URL,
    ...readStorageConfig(process.env),
    CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:3000',
};

export const clientOrigins = env.NODE_ENV === 'production'
    ? [env.CLIENT_URL]
    : [env.CLIENT_URL, 'http://localhost:3000', 'http://localhost:5173'];
