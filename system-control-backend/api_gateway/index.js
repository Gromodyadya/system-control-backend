const express = require('express');
const proxy = require('express-http-proxy');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = process.env.PORT || 8080;

// Middleware для логирования и Trace ID
app.use((req, res, next) => {
    req.requestId = req.headers['x-request-id'] || uuidv4();
    res.setHeader('X-Request-ID', req.requestId);
    console.log(`[GATEWAY] Request ${req.requestId} -> ${req.method} ${req.url}`);
    next();
});

// Ограничение частоты запросов (Rate Limit)
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, 
    max: 100 // 100 запросов за 15 минут
});
app.use(limiter);

// Проверка JWT (Auth Middleware)
const checkAuth = (req, res, next) => {
    // Используем originalUrl, чтобы проверить полный путь
    const fullPath = req.originalUrl; 

    // Пути без авторизации (публичные)
    if (fullPath.includes('/users/auth') || fullPath.includes('/users/register')) {
        return next();
    }

    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return res.status(401).json({ code: 401, message: "No token provided" });

    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
        if (err) return res.status(403).json({ code: 403, message: "Invalid token" });
        req.user = user;
        // Прокидываем данные пользователя в заголовках микросервисам
        req.headers['x-user-id'] = user.id;
        req.headers['x-user-role'] = user.role;
        next();
    });
};

// Проксирование
app.use('/users', checkAuth, proxy(process.env.USERS_SERVICE_URL, {
    proxyReqOptDecorator: (proxyReqOpts, srcReq) => {
        proxyReqOpts.headers['X-Request-ID'] = srcReq.requestId;
        if(srcReq.headers['x-user-id']) {
             proxyReqOpts.headers['x-user-id'] = srcReq.headers['x-user-id'];
        }
        return proxyReqOpts;
    }
}));

app.use('/orders', checkAuth, proxy(process.env.ORDERS_SERVICE_URL, {
    proxyReqOptDecorator: (proxyReqOpts, srcReq) => {
        proxyReqOpts.headers['X-Request-ID'] = srcReq.requestId;
        if(srcReq.headers['x-user-id']) {
             proxyReqOpts.headers['x-user-id'] = srcReq.headers['x-user-id'];
        }
        return proxyReqOpts;
    }
}));

app.listen(PORT, () => console.log(`Gateway running on port ${PORT}`));