const mysql = require("mysql2");

const connection = mysql.createConnection({
    host: "localhost",
    user: "root",
    password: "",
    database: "gym_system"
});

connection.connect((err) => {
    if (err) {
        console.error("Error conectando MySQL:", err);
        return;
    }

    console.log("MySQL conectado");
});

module.exports = connection;