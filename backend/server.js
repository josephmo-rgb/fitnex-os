const mysql = require("mysql2");
const express = require("express");
const cors = require("cors");

const app = express();

app.use(cors());
app.use(express.json({ limit: "50mb" }));

const db = mysql.createConnection({
    host: "localhost",
    user: "root",
    password: "",
    database: "gym_system"
});

db.connect((err) => {

    if (err) {
        console.log(err);
        return;
    }

    console.log("MySQL conectado");

});

app.get("/", (req, res) => {
    res.send("API Gym funcionando");
});

app.get("/api/clientes", (req, res) => {
    

    db.query(
        "SELECT * FROM clientes",
        (err, results) => {

            if (err) {
                return res.status(500).json({
                    error: "Error obteniendo clientes"
                });
            }

            res.json(results);

        }
    );

});

app.post("/api/clientes", (req, res) => {

    console.log(req.body);

    const {
        codigo,
        nombre,
        telefono,
        fecha_inicio,
        membresia,
        meses,
        fecha_vencimiento,
        foto,
        face_descriptor
    } = req.body;

    const sql = `
        INSERT INTO clientes
        (
            codigo,
            nombre,
            telefono,
            fecha_inicio,
            membresia,
            meses,
            fecha_vencimiento,
            foto,
            face_descriptor
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    db.query(
        sql,
        [
            codigo,
            nombre,
            telefono,
            fecha_inicio,
            membresia,
            meses,
            fecha_vencimiento,
            foto,
            JSON.stringify(face_descriptor)
        ],
        (err, result) => {

            if (err) {

                console.log(err);

                return res.status(500).json({
                    error: "Error guardando cliente"
                });

            }

            res.json({
                success: true,
                id: result.insertId
            });

        }
    );

});

app.listen(3000, () => {
    console.log("Servidor corriendo en puerto 3000");
});