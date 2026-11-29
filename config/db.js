import Sequelize from 'sequelize';
import dotenv from 'dotenv';
dotenv.config({path:"variables.env"});

const db = new Sequelize(process.env.BD_NOMBRE,process.env.BD_USER,
    process.env.BD_PASS, {
    host: process.env.BD_HOST,
    port: process.env.BD_PORT,
    dialect: 'mysql',
    // mysql2 devuelve DECIMAL como texto por defecto: así precio llega como número
    dialectOptions: {
        decimalNumbers: true
    },
    // Sin log de SQL durante los tests
    logging: process.env.NODE_ENV === 'test' ? false : console.log,
    define: {
        timestamps: false
    },
    pool: {
        max: 5,
        min: 0,
        acquire: 30000,
        idle: 10000
    }
});

export default db;