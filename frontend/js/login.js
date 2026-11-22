
const API_URL = "http://localhost:3000";

const formulario = document.getElementById("loginForm");
const mensaje = document.getElementById("mensaje");
const boton = document.getElementById("btnLogin");

formulario.addEventListener("submit", async (evento) => {
    evento.preventDefault();

    mensaje.textContent = "";
    mensaje.className = "";
    boton.disabled = true;
    boton.firstChild.textContent = "Verificando... ";

    const datos = {
        empresa_id: Number(document.getElementById("empresa_id").value),
        correo: document.getElementById("correo").value.trim(),
        password: document.getElementById("password").value
    };

    try {
        const respuesta = await fetch(`${API_URL}/api/login`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(datos)
        });

        const resultado = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(
                resultado.mensaje || "No se pudo iniciar sesión."
            );
        }

        if (!resultado.token || !resultado.usuario) {
            throw new Error("La respuesta del servidor no contiene los datos esperados.");
        }

        localStorage.setItem("token", resultado.token);
        localStorage.setItem(
            "usuarioLogueado",
            JSON.stringify(resultado.usuario)
        );

        mensaje.textContent = "¡Inicio de sesión correcto!";
        mensaje.className = "exito";

        setTimeout(() => {
            window.location.href = "dashboard.html";
        }, 500);

        // El dashboard lo crearemos en el siguiente paso.
        // Por ahora confirmamos que el acceso funciona.

    } catch (error) {
        mensaje.textContent = error.message === "Failed to fetch"
            ? "No se pudo conectar. Comprueba que el backend esté encendido."
            : error.message;

        mensaje.className = "error";
    } finally {
        boton.disabled = false;
        boton.firstChild.textContent = "Iniciar sesión ";
    }
});
