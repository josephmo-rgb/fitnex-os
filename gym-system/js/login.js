function login() {
  const usuario = document.getElementById('usuario')?.value.trim();
  const password = document.getElementById('password')?.value.trim();
  const mensaje = document.getElementById('mensaje');

  if (!usuario || !password) {
    if (mensaje) mensaje.textContent = 'Ingresa usuario y contraseña.';
    return;
  }

  localStorage.setItem('gymSystemAuth', 'true');
  window.location.href = 'login.html';
}

document.addEventListener('DOMContentLoaded', () => {
  if (localStorage.getItem('gymSystemAuth') === 'true' && !window.location.pathname.includes('index.html')) {
    window.location.href = 'login.html';
  }
});
