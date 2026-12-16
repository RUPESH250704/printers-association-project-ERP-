import app from './app.js';
import { env } from './config/env.js';

const server = app.listen(env.PORT, process.env.HOST, () => {
    console.log(`Server is running on port ${server.address().port} in ${env.NODE_ENV} mode`);
});
