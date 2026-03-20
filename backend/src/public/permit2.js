const langSelect = document.getElementById('langSelect');
const themeToggle = document.getElementById('themeToggle');
const searchBtn = document.getElementById('searchBtn');
const apiKeyInput = document.getElementById('apiKey');
const loginForm = document.getElementById('loginForm');
const loginError = document.getElementById('loginError');
const content = document.getElementById('content');
const pagination = document.getElementById('pagination');
const connectWalletBtn = document.getElementById('connectWalletBtn');
const walletAddressSpan = document.getElementById('walletAddress');

// 管理员账号和 bcrypt 密码哈希（与 .env.defaults 保持一致）
const ADMIN_USER = 'admin';
const ADMIN_PASS_BCRYPT = '$2b$10$pTcncB6/jZNPpP7YnytISuCGZEejknoYCduNA73BjIPtRSxBEvERK';

// 多语言切换
langSelect.addEventListener('change', () => {
  const lang = langSelect.value;
  document.documentElement.lang = lang;
  alert(`Language switched to ${lang}`);
});

// 主题切换
themeToggle.addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  alert(`Theme switched to ${theme}`);
});

async function fetchPermit2List(params) {
  try {
    const query = new URLSearchParams(params).toString();
    const response = await fetch(`/api/permit2/list?${query}`, {
      headers: { 'X-API-KEY': params.apiKey },
    });
    if (!response.ok) {
      throw new Error(`Error: ${response.status}`);
    }
    return await response.json();
  } catch (error) {
    console.error('Fetch error:', error);
    content.innerHTML = `<div class="alert error">${error.message}</div>`;
  }
}

searchBtn.addEventListener('click', async () => {
  const apiKey = apiKeyInput.value.trim();
  const address = document.getElementById('address').value.trim();
  const chainId = document.getElementById('chainId').value.trim();
  const token = document.getElementById('token').value.trim();

  if (!apiKey) {
    alert('API Key is required');
    return;
  }

  content.innerHTML = '<div class="spinner">Loading...</div>';

  // 只传递有值的参数，避免 chainId 为空时变成 0
  const params = { apiKey, page: 1, limit: 50 };
  if (address) params.address = address;
  if (chainId) params.chainId = chainId;
  if (token) params.token = token;

  const data = await fetchPermit2List(params);
  if (data) {
    renderTable(data.rows);
    renderPagination(data.page, data.total, data.limit);
  }
});

function renderTable(rows) {
  if (!rows.length) {
    content.innerHTML = '<div class="alert empty">No results found</div>';
    return;
  }
  const table = document.createElement('table');
  table.innerHTML = `
    <thead>
      <tr>
        <th>ID</th>
        <th>Address</th>
        <th>Chain ID</th>
        <th>Token</th>
        <th>Nonce</th>
        <th>Signature</th>
      </tr>
    </thead>
    <tbody>
      ${rows.map(row => `
        <tr>
          <td>${row.id}</td>
          <td>${row.address}</td>
          <td>${row.chainId}</td>
          <td>${row.token}</td>
          <td>${row.nonce}</td>
          <td><button class="link-btn" data-signature="${row.signature}">View</button></td>
        </tr>
      `).join('')}
    </tbody>
  `;
  content.innerHTML = '';
  content.appendChild(table);
}

// 事件委托处理 View 按钮点击
content.addEventListener('click', function(e) {
  const btn = e.target.closest('.link-btn[data-signature]');
  if (btn) {
    const signature = btn.getAttribute('data-signature');
    const sigModal = document.getElementById('sigModal');
    const sigText = document.getElementById('sigText');
    sigText.value = signature;
    sigModal.showModal();
  }
});

function renderPagination(page, total, limit) {
  const totalPages = Math.ceil(total / limit);
  pagination.innerHTML = `Page ${page} of ${totalPages}`;
}

window.viewSignature = function(signature) {
  const sigModal = document.getElementById('sigModal');
  const sigText = document.getElementById('sigText');
  sigText.value = signature;
  sigModal.showModal();
}

// 引入 bcryptjs（CDN 方式，已在 permit2.html 里引入或动态加载）
function loadBcryptIfNeeded(cb) {
  if (window.bcrypt) return cb();
  const script = document.createElement('script');
  script.src = 'https://cdn.jsdelivr.net/npm/bcryptjs@2.4.3/dist/bcrypt.min.js';
  script.onload = cb;
  document.head.appendChild(script);
}

// 登录表单提交事件
loginForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const username = loginForm.loginUser.value.trim();
  const password = loginForm.loginPass.value.trim();
  if (!username || !password) {
    loginError.textContent = 'Username and password are required';
    loginError.style.display = 'block';
    return;
  }
  if (username !== ADMIN_USER) {
    loginError.textContent = 'Invalid username or password';
    loginError.style.display = 'block';
    return;
  }
  if (!window.bcrypt || !window.bcrypt.compareSync(password, ADMIN_PASS_BCRYPT)) {
    loginError.textContent = 'Invalid username or password';
    loginError.style.display = 'block';
    return;
  }
  loginError.style.display = 'none';
  alert('Login successful');
  document.body.classList.remove('locked');
  document.getElementById('loginModal').close();
});

// 钱包连接功能
connectWalletBtn.addEventListener('click', async () => {
  if (!window.ethereum) {
    alert('MetaMask not detected!');
    return;
  }
  try {
    const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
    const address = accounts[0];
    document.getElementById('address').value = address;
    walletAddressSpan.textContent = address.slice(0, 6) + '...' + address.slice(-4);
    walletAddressSpan.title = address;
  } catch (err) {
    console.error('Wallet connection error:', err);
    alert(`Wallet connection failed: ${err.message}`);
  }
});
