import { env } from './env.js';

export const cloudflareConfig = {
    accountId: env.CLOUDFLARE_ACCOUNT_ID,
    apiToken: env.CLOUDFLARE_API_TOKEN,
    kvNamespace: env.CLOUDFLARE_KV_NAMESPACE,
};
