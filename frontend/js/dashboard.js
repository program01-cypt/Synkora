
const API_URL = "http://localhost:3000";

const token = localStorage.getItem("token");
const usuarioGuardado = localStorage.getItem("usuarioLogueado");

// Sin sesión, el usuario debe volver al login.
if (!token || !usuarioGuardado) {
    window.location.replace("login.html");
} else {
    try {
        const usuario = JSON.parse(usuarioGuardado);

        document.getElementById("userName").textContent =
            usuario.nombre || usuario.correo || "Usuario";

        document.getElementById("userRole").textContent =
            usuario.rol || "Miembro";

        document.getElementById("userAvatar").textContent =
            (usuario.nombre || usuario.correo || "U")
                .trim()
                .charAt(0)
                .toUpperCase();
    } catch (error) {
        localStorage.removeItem("token");
        localStorage.removeItem("usuarioLogueado");
        window.location.replace("login.html");
    }
}

// Cerrar sesión.
document.getElementById("btnLogout").addEventListener("click", () => {
    localStorage.removeItem("token");
    localStorage.removeItem("usuarioLogueado");
    window.location.replace("login.html");
});

// Por ahora, los indicadores de inventario esperan la conexión real con la API.
async function cargarResumenInventario() {
    try {
        const respuesta = await fetch(`${API_URL}/api/productos`, {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        if (!respuesta.ok) {
            throw new Error("No se pudo consultar el inventario.");
        }

        const resultado = await respuesta.json();

        // La API devuelve un objeto con "productos" y "total".
        const productos = resultado.productos || [];

        // Contar productos registrados.
        document.getElementById("totalProductos").textContent =
            resultado.total ?? productos.length;

        // Contar productos cuyo stock es igual o inferior al mínimo.
        const productosStockBajo = productos.filter(producto =>
            Number(producto.stock) <= Number(producto.stock_minimo)
        );

        document.getElementById("stockBajo").textContent =
            productosStockBajo.length;

        // Actualizar el estado del módulo.
        document.getElementById("inventoryStatus").textContent =
            "Inventario conectado correctamente";

        document.getElementById("inventoryTag").textContent =
            "Conectado";

        console.log("Inventario cargado correctamente:", resultado);

    } catch (error) {
        console.error("Error al cargar inventario:", error);

        document.getElementById("totalProductos").textContent = "—";
        document.getElementById("stockBajo").textContent = "—";

        document.getElementById("inventoryStatus").textContent =
            "No se pudo consultar la API";

        document.getElementById("inventoryTag").textContent =
            "Por revisar";
    }
}

if (token && usuarioGuardado) {
    cargarResumenInventario();
}
