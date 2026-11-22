const express = require("express");
require("dotenv").config();

const pool = require("./database");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const verificarToken = require("./auth");
const rutasProductos = require("./productos");
const rutasVentas = require("./ventas");
const rutasClientes = require("./clientes");
const cors = require("cors");


const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors({
    origin: [
        'http://127.0.0.1:5500',
        'http://127.0.0.1:5501'
    ]
}));

app.use(express.json());
app.use("/api/productos", rutasProductos);
app.use("/api/ventas", rutasVentas);
app.use("/api/clientes", rutasClientes);
// ==========================================
// RUTA PRINCIPAL
// ==========================================

app.get("/", (req, res) => {
    res.json({
        mensaje: "Bienvenido a Synkora",
        estado: "Servidor funcionando correctamente"
    });
});

// ==========================================
// CONSULTAR EMPRESA DEL USUARIO AUTENTICADO
// ==========================================

app.get("/api/empresas", verificarToken, async (req, res) => {
    try {
        const empresaId = req.usuario.empresa_id;

        const [empresas] = await pool.execute(
            `SELECT id, nombre, rubro, correo, telefono, estado, creado_en
             FROM empresas
             WHERE id = ?`,
            [empresaId]
        );

        return res.json({
            total: empresas.length,
            empresas
        });
    } catch (error) {
        console.error("Error al consultar empresa:", error.message);

        return res.status(500).json({
            mensaje: "Error al obtener la empresa"
        });
    }
});

// ==========================================
// REGISTRAR UNA EMPRESA
// ==========================================
// Deshabilitado públicamente.
// La creación inicial de empresas requiere
// un proceso administrativo controlado.

app.post("/api/empresas", (req, res) => {
    return res.status(403).json({
        mensaje: "La creación de empresas requiere autorización administrativa"
    });
});

// ==========================================
// REGISTRAR UN USUARIO EN LA EMPRESA
// ==========================================
// Solo el dueño autenticado puede crear usuarios
// dentro de su propia empresa.
// No se permite crear otros dueños mediante esta ruta.

app.post("/api/usuarios", verificarToken, async (req, res) => {
    try {
        const { nombre, correo, password, rol } = req.body;

        const empresaId = req.usuario.empresa_id;

        if (req.usuario.rol !== "dueno") {
            return res.status(403).json({
                mensaje: "Solo el dueño puede registrar usuarios"
            });
        }

        if (
            typeof nombre !== "string" ||
            !nombre.trim() ||
            typeof correo !== "string" ||
            !correo.trim() ||
            typeof password !== "string"
        ) {
            return res.status(400).json({
                mensaje: "Completa correctamente los campos obligatorios"
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                mensaje: "La contraseña debe tener al menos 8 caracteres"
            });
        }

        const correoNormalizado = correo.trim().toLowerCase();

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoNormalizado)) {
            return res.status(400).json({
                mensaje: "El correo no tiene un formato válido"
            });
        }

        const rolesPermitidos = ["vendedor", "inventario"];
        const rolUsuario = rol || "vendedor";

        if (!rolesPermitidos.includes(rolUsuario)) {
            return res.status(400).json({
                mensaje: "Solo se pueden asignar los roles vendedor o inventario"
            });
        }

        const [empresas] = await pool.execute(
            "SELECT id FROM empresas WHERE id = ?",
            [empresaId]
        );

        if (empresas.length === 0) {
            return res.status(404).json({
                mensaje: "La empresa del usuario no existe"
            });
        }

        const passwordHash = await bcrypt.hash(password, 12);

        const [resultado] = await pool.execute(
            `INSERT INTO usuarios
                (empresa_id, nombre, correo, password_hash, rol)
             VALUES (?, ?, ?, ?, ?)`,
            [
                empresaId,
                nombre.trim(),
                correoNormalizado,
                passwordHash,
                rolUsuario
            ]
        );

        return res.status(201).json({
            mensaje: "Usuario registrado correctamente",
            id: resultado.insertId
        });
    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                mensaje: "Ese correo ya está registrado en esta empresa"
            });
        }

        console.error("Error al registrar usuario:", error.message);

        return res.status(500).json({
            mensaje: "No se pudo registrar el usuario"
        });
    }
});

// ==========================================
// INICIAR SESIÓN Y GENERAR TOKEN JWT
// ==========================================

app.post("/api/login", async (req, res) => {
    try {
        const { correo, password, empresa_id } = req.body;

        if (
            typeof correo !== "string" ||
            !correo.trim() ||
            typeof password !== "string" ||
            !password ||
            !Number.isSafeInteger(empresa_id) ||
            empresa_id <= 0
        ) {
            return res.status(400).json({
                mensaje: "Completa correctamente todos los campos"
            });
        }

        if (!process.env.JWT_SECRET) {
            console.error("JWT_SECRET no está configurado");

            return res.status(500).json({
                mensaje: "Error de configuración del servidor"
            });
        }

        const correoNormalizado = correo.trim().toLowerCase();

        const [usuarios] = await pool.execute(
            `SELECT id, empresa_id, nombre, correo,
                    password_hash, rol, estado
             FROM usuarios
             WHERE correo = ? AND empresa_id = ?
             LIMIT 1`,
            [correoNormalizado, empresa_id]
        );

        if (usuarios.length === 0) {
            return res.status(401).json({
                mensaje: "Correo, contraseña o empresa incorrectos"
            });
        }

        const usuario = usuarios[0];

        if (usuario.estado !== "activo") {
            return res.status(403).json({
                mensaje: "Este usuario está inactivo"
            });
        }

        const passwordValida = await bcrypt.compare(
            password,
            usuario.password_hash
        );

        if (!passwordValida) {
            return res.status(401).json({
                mensaje: "Correo, contraseña o empresa incorrectos"
            });
        }

        const token = jwt.sign(
            {
                id: usuario.id,
                empresa_id: usuario.empresa_id,
                rol: usuario.rol
            },
            process.env.JWT_SECRET,
            {
                expiresIn: "1h"
            }
        );

        return res.json({
            mensaje: "Inicio de sesión correcto",
            token,
            usuario: {
                id: usuario.id,
                empresa_id: usuario.empresa_id,
                nombre: usuario.nombre,
                correo: usuario.correo,
                rol: usuario.rol
            }
        });
    } catch (error) {
        console.error("Error al iniciar sesión:", error.message);

        return res.status(500).json({
            mensaje: "No se pudo iniciar sesión"
        });
    }
});

// ==========================================
// VERIFICAR CONEXIÓN CON MYSQL
// ==========================================

app.get("/api/health/db", async (req, res) => {
    try {
        const [rows] = await pool.query("SELECT 1 AS conectado");

        return res.json({
            mensaje: "Conexión con MySQL exitosa",
            baseDatos: process.env.DB_NAME,
            conectado: rows[0].conectado === 1
        });
    } catch (error) {
        console.error("Error al conectar con MySQL:", error.message);

        return res.status(500).json({
            mensaje: "No se pudo conectar con MySQL"
        });
    }
});

// ==========================================
// INICIAR SERVIDOR
// ==========================================

app.listen(PORT, () => {
    console.log(`Synkora ejecutándose en http://localhost:${PORT}`);
});
