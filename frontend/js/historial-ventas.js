
const API_URL = "http://localhost:3000";

const token = localStorage.getItem("token");

let ventasOriginales = [];

const formatoMoneda = new Intl.NumberFormat("es-PE", {
    style: "currency",
    currency: "PEN"
});

const elemento = (id) => document.getElementById(id);

function escaparHTML(valor) {
    return String(valor ?? "").replace(/[&<>"']/g, caracter => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[caracter]);
}

function mostrarMensaje(texto, error = false) {
    const mensaje = elemento("mensaje");

    mensaje.textContent = texto;
    mensaje.style.color = error ? "#fb7185" : "#8b97aa";
}

function obtenerUsuario() {
    try {
        return JSON.parse(localStorage.getItem("usuarioLogueado") || "null");
    } catch {
        return null;
    }
}

function formatearFecha(fecha) {
    if (!fecha) return "—";

    const fechaValida = new Date(fecha);

    if (Number.isNaN(fechaValida.getTime())) {
        return "—";
    }

    return fechaValida.toLocaleString("es-PE", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function mostrarDatosUsuario() {
    const usuario = obtenerUsuario();

    if (!token || !usuario) {
        window.location.href = "login.html";
        return false;
    }

    const nombre = usuario.nombre || usuario.nombre_completo || "Usuario";
    const rol = usuario.rol || usuario.role || "Miembro";

    elemento("userName").textContent = nombre;
    elemento("userRole").textContent = rol;
    elemento("userAvatar").textContent = nombre.charAt(0).toUpperCase();

    return true;
}

function renderizarVentas(ventas) {
    const tabla = elemento("tablaVentas");

    if (ventas.length === 0) {
        tabla.innerHTML = `
            <tr>
                <td colspan="8" class="empty">
                    No se encontraron ventas.
                </td>
            </tr>
        `;

        elemento("contadorVentas").textContent = "0 ventas encontradas";
        return;
    }

    tabla.innerHTML = ventas.map(venta => {
        const estado = String(venta.estado || "").toLowerCase();
        const claseEstado = estado === "anulada" ? "status anulada" : "status";

        return `
            <tr>
                <td class="sale-number">
                    ${escaparHTML(venta.numero_venta)}
                </td>
                <td>
                    ${escaparHTML(venta.cliente_nombre || "Cliente general")}
                </td>
                <td>
                    ${escaparHTML(venta.vendedor || "No disponible")}
                </td>
                <td>
                    ${escaparHTML(venta.productos_diferentes ?? 0)}
                </td>
                <td>
                    ${escaparHTML(formatearFecha(venta.creado_en))}
                </td>
                <td>
                    ${escaparHTML(venta.metodo_pago || "—")}
                </td>
                <td class="sale-total">
                    ${escaparHTML(formatoMoneda.format(Number(venta.total) || 0))}
                </td>
                <td>
                    <span class="${claseEstado}">
                        ${escaparHTML(estado || "desconocido")}
                    </span>
                </td>
            </tr>
        `;
    }).join("");

    elemento("contadorVentas").textContent =
        `${ventas.length} ${ventas.length === 1 ? "venta encontrada" : "ventas encontradas"}`;
}

function actualizarResumen(ventas) {
    const completadas = ventas.filter(
        venta => String(venta.estado).toLowerCase() === "completada"
    );

    const ingresos = completadas.reduce(
        (suma, venta) => suma + (Number(venta.total) || 0),
        0
    );

    elemento("totalVentas").textContent = ventas.length;
    elemento("ingresosTotales").textContent = formatoMoneda.format(ingresos);

    elemento("ultimaVenta").textContent = ventas.length
        ? formatearFecha(ventas[0].creado_en)
        : "Sin ventas";
}

function filtrarVentas() {
    const busqueda = elemento("busqueda").value.trim().toLowerCase();

    const filtradas = ventasOriginales.filter(venta => {
        const texto = [
            venta.numero_venta,
            venta.cliente_nombre,
            venta.vendedor,
            venta.metodo_pago,
            venta.estado
        ].join(" ").toLowerCase();

        return texto.includes(busqueda);
    });

    renderizarVentas(filtradas);
}

async function cargarVentas() {
    const boton = elemento("btnActualizar");

    boton.disabled = true;
    mostrarMensaje("Cargando historial de ventas...");

    try {
        const respuesta = await fetch(`${API_URL}/api/ventas/historial`, {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        const datos = await respuesta.json();

        if (respuesta.status === 401 || respuesta.status === 403) {
            localStorage.removeItem("token");
            localStorage.removeItem("usuarioLogueado");
            window.location.href = "login.html";
            return;
        }

        if (!respuesta.ok) {
            throw new Error(datos.mensaje || "No se pudo cargar el historial.");
        }

        ventasOriginales = Array.isArray(datos.ventas) ? datos.ventas : [];

        actualizarResumen(ventasOriginales);
        filtrarVentas();
        mostrarMensaje(`Historial actualizado correctamente. Se cargaron ${ventasOriginales.length} ventas.`);
    } catch (error) {
        console.error("Error al cargar historial:", error);

        mostrarMensaje(
            error.message || "No se pudo conectar con el servidor.",
            true
        );

        elemento("tablaVentas").innerHTML = `
            <tr>
                <td colspan="8" class="empty">
                    No se pudo cargar el historial. Comprueba que el backend esté activo.
                </td>
            </tr>
        `;
    } finally {
        boton.disabled = false;
    }
}

elemento("btnActualizar").addEventListener("click", cargarVentas);
elemento("busqueda").addEventListener("input", filtrarVentas);

elemento("btnLogout").addEventListener("click", () => {
    localStorage.removeItem("token");
    localStorage.removeItem("usuarioLogueado");
    window.location.href = "login.html";
});

if (mostrarDatosUsuario()) {
    cargarVentas();
}
