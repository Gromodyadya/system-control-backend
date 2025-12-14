const express = require('express');
const proxy = require('express-http-proxy');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yamljs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 8080;

// --- ПОДКЛЮЧЕНИЕ ДОКУМЕНТАЦИИ (SWAGGER) ---
try {
    const swaggerDocument = YAML.load(path.join(__dirname, 'openapi.yaml'));
    app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
    console.log('[GATEWAY] Documentation available at http://localhost:8080/api-docs');
} catch (e) {
    console.error('[GATEWAY] Warning: openapi.yaml not found or invalid', e.message);
}
// ------------------------------------------

// Middleware для логирования и Trace ID
app.use((req, res, next) => {
    req.requestId = req.headers['x-request-id'] || uuidv4();
    res.setHeader('X-Request-ID', req.requestId);
    console.log(`[GATEWAY] Request ${req.requestId} -> ${req.method} ${req.originalUrl}`);
    next();
});

const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, 
    max: 100 
});
app.use(limiter);

const checkAuth = (req, res, next) => {
    const fullPath = req.originalUrl; 
    
    // Разрешаем доступ к документации без пароля!
    if (fullPath.includes('/users/auth') || fullPath.includes('/users/register') || fullPath.includes('/api-docs')) {
        return next();
    }

    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return res.status(401).json({ code: 401, message: "No token provided" });

    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
        if (err) return res.status(403).json({ code: 403, message: "Invalid token" });
        req.user = user;
        req.headers['x-user-id'] = user.id;
        req.headers['x-user-role'] = user.role;
        next();
    });
};

app.use('/users', checkAuth, proxy(process.env.USERS_SERVICE_URL, {
    proxyReqOptDecorator: (proxyReqOpts, srcReq) => {
        proxyReqOpts.headers['X-Request-ID'] = srcReq.requestId;
        if(srcReq.headers['x-user-id']) proxyReqOpts.headers['x-user-id'] = srcReq.headers['x-user-id'];
        return proxyReqOpts;
    }
}));

app.use('/orders', checkAuth, proxy(process.env.ORDERS_SERVICE_URL, {
    proxyReqOptDecorator: (proxyReqOpts, srcReq) => {
        proxyReqOpts.headers['X-Request-ID'] = srcReq.requestId;
        if(srcReq.headers['x-user-id']) proxyReqOpts.headers['x-user-id'] = srcReq.headers['x-user-id'];
        return proxyReqOpts;
    }
}));

app.listen(PORT, () => console.log(`Gateway running on port ${PORT}`));