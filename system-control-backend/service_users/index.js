const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs'); // npm install bcryptjs
const { v4: uuidv4 } = require('uuid');
const bodyParser = require('body-parser');

// Имитация БД (Для оценки 5 лучше подключить PG, но для примера массив)
// В реальном коде используй pg.Client или ORM (Sequelize/Prisma)
const users = []; 

const app = express();
app.use(bodyParser.json());

const responseSuccess = (data) => ({ success: true, data });
const responseError = (code, message) => ({ success: false, error: { code, message } });

// Регистрация
app.post('/register', async (req, res) => {
    const { email, password, name } = req.body;
    if (!email || !password) return res.status(400).json(responseError(400, "Fields required"));
    
    // Проверка дубликата
    if (users.find(u => u.email === email)) {
        return res.status(409).json(responseError(409, "User already exists"));
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = {
        id: uuidv4(),
        email,
        password: hashedPassword,
        name,
        role: 'user', // или ['user']
        createdAt: new Date()
    };
    users.push(newUser);
    res.status(201).json(responseSuccess({ id: newUser.id }));
});

// Вход
app.post('/auth', async (req, res) => {
    const { email, password } = req.body;
    const user = users.find(u => u.email === email);
    
    if (!user || !(await bcrypt.compare(password, user.password))) {
        return res.status(401).json(responseError(401, "Invalid credentials"));
    }

    const token = jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' });
    res.json(responseSuccess({ token }));
});

// Профиль
app.get('/profile', (req, res) => {
    const userId = req.headers['x-user-id']; // Получаем от Gateway
    const user = users.find(u => u.id === userId);
    if (!user) return res.status(404).json(responseError(404, "User not found"));
    
    const { password, ...safeUser } = user;
    res.json(responseSuccess(safeUser));
});

app.listen(3000, () => console.log('Users service running'));