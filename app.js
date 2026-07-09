/**
 * Cisco Show Run Analyzer - Frontend UI Logic (Refactored)
 */

// App State
let parser = new ConfigParser();
let currentText = '';
let currentFileName = 'running-config.txt';
let selectedElement = null;
let currentFilter = 'all';

// DOM Elements - View Toggles
const navTabWorkspace = document.getElementById('navTabWorkspace');
const navTabCompare = document.getElementById('navTabCompare');
const viewWorkspace = document.getElementById('viewWorkspace');
const viewCompare = document.getElementById('viewCompare');

// DOM Elements - Landing Paste
const landingPasteContainer = document.getElementById('landingPasteContainer');
const txtLandingPaste = document.getElementById('txtLandingPaste');
const btnAnalyzeLanding = document.getElementById('btnAnalyzeLanding');
const btnFileLanding = document.getElementById('btnFileLanding');

// DOM Elements - Code presentation wrapper
const codeViewWrapperActive = document.getElementById('codeViewWrapperActive');
const currentFileNameEl = document.getElementById('currentFileName');
const btnCopyView = document.getElementById('btnCopyView');
const btnResetView = document.getElementById('btnResetView');
const btnClearConfig = document.getElementById('btnClearConfig');
const codeDisplayWrapper = document.getElementById('codeDisplayWrapper');
const lineNumbers = document.getElementById('lineNumbers');
const codeContent = document.getElementById('codeContent');

// DOM Elements - Header actions & Info
const btnLoadConfig = document.getElementById('btnLoadConfig');
const statusBadge = document.getElementById('statusBadge');
const fileInfo = document.getElementById('fileInfo');

// DOM Elements - Left Sidebar
const panelLeft = document.getElementById('panelLeft');
const inputSearch = document.getElementById('inputSearch');
const searchClear = document.getElementById('searchClear');
const chkRegex = document.getElementById('chkRegex');
const chkExtractSection = document.getElementById('chkExtractSection');
const searchResultsInfo = document.getElementById('searchResultsInfo');
const outlineTree = document.getElementById('outlineTree');
const outlineCount = document.getElementById('outlineCount');

// DOM Elements - Right Sidebar
const panelRight = document.getElementById('panelRight');
const interfaceCount = document.getElementById('interfaceCount');
const tableInterfacesBody = document.getElementById('tableInterfacesBody');
const inspectorContent = document.getElementById('inspectorContent');
const btnClearInspector = document.getElementById('btnClearInspector');

// DOM Elements - Diff View
const diffEmptyState = document.getElementById('diffEmptyState');
const btnDiffLoadSecond = document.getElementById('btnDiffLoadSecond');
const txtPasteCompare = document.getElementById('txtPasteCompare');
const btnAnalyzeComparePaste = document.getElementById('btnAnalyzeComparePaste');
const diffViewWrapper = document.getElementById('diffViewWrapper');
const diffLeftContent = document.getElementById('diffLeftContent');
const diffRightContent = document.getElementById('diffRightContent');
const diffLeftScroll = document.getElementById('diffLeftScroll');
const diffRightScroll = document.getElementById('diffRightScroll');
const diffStats = document.getElementById('diffStats');
const btnResetDiff = document.getElementById('btnResetDiff');
const diffLeftTitle = document.getElementById('diffLeftTitle');
const diffRightTitle = document.getElementById('diffRightTitle');

// Initialize Events
window.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    resetAppState();
    setupWebView2Listener();
});

function setupWebView2Listener() {
    if (window.chrome && window.chrome.webview) {
        window.chrome.webview.addEventListener('message', event => {
            try {
                const result = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
                if (result && result.success) {
                    if (result.target === 'primary') {
                        loadConfigurationText(result.content, result.file_name);
                    } else if (result.target === 'secondary') {
                        compareConfigurations(result.content, result.file_name);
                    }
                } else if (result && result.error) {
                    alert('Błąd wczytywania pliku: ' + result.error);
                }
            } catch (e) {
                console.error('Błąd przetwarzania wiadomości z hosta C#:', e);
            }
        });
    }
}

function setupEventListeners() {
    // Header navigation view switching
    navTabWorkspace.addEventListener('click', () => switchView('workspace'));
    navTabCompare.addEventListener('click', () => switchView('compare'));

    // File loading triggers
    btnLoadConfig.addEventListener('click', handleOpenFile);
    btnFileLanding.addEventListener('click', handleOpenFile);
    btnDiffLoadSecond.addEventListener('click', handleOpenSecondFile);

    // Analyze pasted content on Landing Page
    btnAnalyzeLanding.addEventListener('click', () => {
        const text = txtLandingPaste.value.trim();
        if (text) {
            loadConfigurationText(text, 'wklejona_konfiguracja.txt');
        } else {
            alert('Proszę wkleić konfigurację switcha.');
        }
    });

    // Clear active config
    btnClearConfig.addEventListener('click', () => {
        if (confirm('Czy na pewno chcesz wyczyścić bieżącą analizę i wkleić nową konfigurację?')) {
            resetAppState();
        }
    });

    // Search input handlers
    inputSearch.addEventListener('input', debounce(handleSearch, 200));
    searchClear.addEventListener('click', () => {
        inputSearch.value = '';
        searchClear.style.display = 'none';
        handleSearch();
    });
    chkRegex.addEventListener('change', handleSearch);
    chkExtractSection.addEventListener('change', handleSearch);

    // Code presentation actions
    btnCopyView.addEventListener('click', handleCopyVisibleText);
    btnResetView.addEventListener('click', () => {
        inputSearch.value = '';
        searchClear.style.display = 'none';
        renderConfigView();
        searchResultsInfo.textContent = '';
    });

    // Interface summary grid filter chips
    document.querySelectorAll('.filter-chip').forEach(chip => {
        chip.addEventListener('click', (e) => {
            document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
            e.target.classList.add('active');
            currentFilter = e.target.dataset.filter;
            renderInterfaceTable();
        });
    });

    // Interface summary grid column sorting
    document.querySelectorAll('#tableInterfaces th').forEach(th => {
        th.addEventListener('click', () => {
            const prop = th.dataset.sort;
            if (prop) sortInterfacesTable(prop);
        });
    });

    // Clear Inspector details
    btnClearInspector.addEventListener('click', resetInspector);

    // Diff compare pasted content
    btnAnalyzeComparePaste.addEventListener('click', () => {
        const text = txtPasteCompare.value.trim();
        if (text) {
            compareConfigurations(text, 'wklejona_referencyjna.txt');
        } else {
            alert('Proszę wkleić drugą konfigurację do porównania.');
        }
    });

    // Reset comparison
    btnResetDiff.addEventListener('click', resetDiffView);

    // Synced scrolling in full-screen side-by-side diff
    diffLeftScroll.addEventListener('scroll', () => {
        diffRightScroll.scrollTop = diffLeftScroll.scrollTop;
        diffRightScroll.scrollLeft = diffLeftScroll.scrollLeft;
    });
    diffRightScroll.addEventListener('scroll', () => {
        diffLeftScroll.scrollTop = diffRightScroll.scrollTop;
        diffLeftScroll.scrollLeft = diffRightScroll.scrollLeft;
    });
}

function resetAppState() {
    // Reset internal models
    parser = new ConfigParser();
    currentText = '';
    selectedElement = null;
    currentFilter = 'all';

    // Clear inputs
    txtLandingPaste.value = '';
    inputSearch.value = '';
    searchClear.style.display = 'none';
    searchResultsInfo.textContent = '';
    
    // UI Layout defaults
    landingPasteContainer.classList.remove('hidden');
    codeViewWrapperActive.classList.add('hidden');
    
    // Status Badge & Labels
    statusBadge.className = 'status-badge status-empty';
    statusBadge.textContent = 'Brak konfiguracji';
    fileInfo.textContent = 'Wklej lub wczytaj running-config';
    
    // Disable left/right sidebars
    panelLeft.classList.remove('active');
    panelRight.classList.remove('active');
    inputSearch.setAttribute('disabled', 'true');
    
    // Clear list grids
    outlineTree.innerHTML = '<div class="outline-empty-msg">Brak ustrukturyzowanych sekcji</div>';
    outlineCount.textContent = '0';
    tableInterfacesBody.innerHTML = `<tr><td colspan="3" class="table-empty">Wklej konfigurację</td></tr>`;
    interfaceCount.textContent = '0';
    
    resetInspector();
    resetDiffView();
    switchView('workspace');
}

// Switch between full screen views
function switchView(viewName) {
    if (viewName === 'workspace') {
        navTabWorkspace.classList.add('active');
        navTabCompare.classList.remove('active');
        viewWorkspace.classList.remove('hidden');
        viewCompare.classList.add('hidden');
    } else {
        navTabCompare.classList.add('active');
        navTabWorkspace.classList.remove('active');
        viewCompare.classList.remove('hidden');
        viewWorkspace.classList.add('hidden');
        
        // If diff has content, auto-scroll to sync
        setTimeout(() => {
            diffRightScroll.scrollTop = diffLeftScroll.scrollTop;
        }, 100);
    }
}

// Load files using C# WPF WebView2 message channel
function handleOpenFile() {
    if (window.chrome && window.chrome.webview) {
        window.chrome.webview.postMessage(JSON.stringify({ action: 'selectFile', target: 'primary' }));
    } else {
        // Fallback for standalone browser testing
        openFileViaInput((content, name) => loadConfigurationText(content, name));
    }
}

function handleOpenSecondFile() {
    if (window.chrome && window.chrome.webview) {
        window.chrome.webview.postMessage(JSON.stringify({ action: 'selectFile', target: 'secondary' }));
    } else {
        openFileViaInput((content, name) => compareConfigurations(content, name));
    }
}

function openFileViaInput(callback) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.txt,.cfg,.log,.conf';
    input.onchange = (e) => {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (evt) => callback(evt.target.result, file.name);
            reader.readAsText(file);
        }
    };
    input.click();
}

// Load and Parse Active Configuration text
function loadConfigurationText(text, filename) {
    currentText = text;
    currentFileName = filename;

    // Parse configuration hierarchy
    parser.parse(text);

    // Update headers
    currentFileNameEl.textContent = filename;
    fileInfo.textContent = filename;

    // Badge styling
    statusBadge.className = 'status-badge';
    if (parser.platform === 'Nexus') {
        statusBadge.classList.add('status-nexus');
        statusBadge.textContent = 'Nexus (NX-OS)';
    } else if (parser.platform === 'Catalyst') {
        statusBadge.classList.add('status-catalyst');
        statusBadge.textContent = 'Catalyst (IOS)';
    } else {
        statusBadge.classList.add('status-empty');
        statusBadge.textContent = 'Cisco Generic';
    }

    // Toggle panels visibility
    landingPasteContainer.classList.add('hidden');
    codeViewWrapperActive.classList.remove('hidden');
    panelLeft.classList.add('active');
    panelRight.classList.add('active');
    
    // Enable search
    inputSearch.removeAttribute('disabled');

    // Build sidebar trees & grids
    renderOutlineTree();
    renderConfigView();
    renderInterfaceTable();
    resetInspector();
}

// Build Sidebar Navigation Outline Tree
function renderOutlineTree() {
    const outline = parser.getOutline();
    outlineTree.innerHTML = '';
    
    let totalSections = 0;

    if (outline.length === 0) {
        outlineTree.innerHTML = '<div class="outline-empty-msg">Brak sekcji do wyświetlenia</div>';
        outlineCount.textContent = '0';
        return;
    }

    outline.forEach((group, index) => {
        const groupEl = document.createElement('div');
        groupEl.className = 'outline-group';

        const headerEl = document.createElement('div');
        headerEl.className = 'outline-group-header';
        headerEl.innerHTML = `
            <span>${group.name}</span>
            <span class="badge">${group.items.length}</span>
        `;
        
        const itemsEl = document.createElement('div');
        itemsEl.className = 'outline-group-items';
        
        // Auto-expand first two groups (usually Interfaces/VLANs)
        if (index > 1) {
            itemsEl.classList.add('collapsed');
        }

        headerEl.addEventListener('click', () => {
            itemsEl.classList.toggle('collapsed');
        });

        group.items.forEach(item => {
            totalSections++;
            const itemEl = document.createElement('div');
            itemEl.className = 'outline-item';
            itemEl.innerHTML = `
                <span>${escapeHtml(item.title)}</span>
                ${item.tag ? `<span class="outline-item-tag">${escapeHtml(item.tag)}</span>` : ''}
            `;
            
            itemEl.addEventListener('click', () => {
                document.querySelectorAll('.outline-item').forEach(el => el.classList.remove('active'));
                itemEl.classList.add('active');
                
                scrollToLine(item.startLine);
                selectLineElement(item.startLine);
                inspectElement(group.type, item.title.split(' ')[0]);
            });

            itemsEl.appendChild(itemEl);
        });

        groupEl.appendChild(headerEl);
        groupEl.appendChild(itemsEl);
        outlineTree.appendChild(groupEl);
    });

    outlineCount.textContent = totalSections;
}

// Render Highlighted Configuration Lines
function renderConfigView(filteredLines = null) {
    codeContent.innerHTML = '';
    lineNumbers.innerHTML = '';

    const linesToRender = filteredLines || parser.rawLines.map((line, idx) => ({ text: line, originalIdx: idx }));
    
    let lineNumsStr = '';
    let codeStr = '';

    linesToRender.forEach(lineObj => {
        const i = lineObj.originalIdx;
        lineNumsStr += `<div>${i + 1}</div>`;
        const highlighted = highlightLine(lineObj.text, i);
        codeStr += `<div class="code-line" id="L-${i}" data-line="${i}">${highlighted}</div>`;
    });

    lineNumbers.innerHTML = lineNumsStr;
    codeContent.innerHTML = codeStr;

    // Attach row select listeners
    codeContent.querySelectorAll('.code-line').forEach(el => {
        el.addEventListener('click', (e) => {
            if (e.target.classList.contains('clickable-token')) return;
            
            const idx = parseInt(el.dataset.line);
            selectLineElement(idx);
            
            const lineText = parser.rawLines[idx];
            const sectionIdx = parser.lineSectionMap[idx];
            const section = parser.sections[sectionIdx];
            
            if (section && section.startLine === idx) {
                // If clicked line starts a known section, inspect it
                inspectElement(section.type, section.title.split(' ').slice(1).join(' '));
            }
        });
    });

    // Attach token click listeners
    codeContent.querySelectorAll('.clickable-token').forEach(tok => {
        tok.addEventListener('click', () => {
            handleTokenClick(tok.dataset.token);
        });
    });
}

function handleTokenClick(token) {
    const target = parser.tokenTargets[token];
    if (target) {
        scrollToLine(target.targetLineIndex);
        selectLineElement(target.targetLineIndex);
        inspectElement(target.type, token);
    }
}

function selectLineElement(lineIdx) {
    document.querySelectorAll('.code-line').forEach(el => el.classList.remove('line-highlight'));
    const targetEl = document.getElementById(`L-${lineIdx}`);
    if (targetEl) {
        targetEl.classList.add('line-highlight');
    }
}

function scrollToLine(lineIdx) {
    const el = document.getElementById(`L-${lineIdx}`);
    if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
}

function highlightLine(line, index) {
    if (line.trim().startsWith('!')) {
        return `<span class="syntax-comment">${escapeHtml(line)}</span>`;
    }
    
    let html = escapeHtml(line);
    
    // Main Headers
    if (line.startsWith('interface ')) {
        return `<span class="syntax-interface">${html}</span>`;
    }
    
    if (line.startsWith('router bgp ') || 
        line.startsWith('router ospf ') || 
        line.startsWith('router eigrp ') || 
        line.startsWith('router ospfv3 ') || 
        line.startsWith('router rip') || 
        line.startsWith('vlan ') || 
        line.startsWith('ip access-list ') || 
        line.startsWith('ipv6 access-list ') || 
        line.startsWith('mac access-list ') || 
        line.startsWith('vrf context ') || 
        line.startsWith('ip vrf ') || 
        line.startsWith('route-map ') ||
        line.startsWith('username ') || 
        line.startsWith('vpc domain ') || 
        line.startsWith('switch virtual ')) {
        return `<span class="syntax-header">${html}</span>`;
    }

    // IP address matching
    html = html.replace(/(\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b)/g, '<span class="syntax-ip">$1</span>');
    html = html.replace(/(\/\d{1,2}\b)/g, '<span class="syntax-ip">$1</span>');

    // Keywords highlighting
    html = html.replace(/\b(shutdown)\b/g, '<span class="syntax-keyword" style="color:var(--color-danger);font-weight:bold;">$1</span>');
    html = html.replace(/\b(no shutdown)\b/g, '<span class="syntax-keyword" style="color:var(--color-success);font-weight:bold;">$1</span>');
    html = html.replace(/\b(switchport|no switchport|description|ip address|ipv6 address|vrf forwarding|vrf member|channel-group|route-map|prefix-list|match|set|vpc|username|privilege|password|secret|domain|peer-keepalive)\b/g, '<span class="syntax-keyword">$1</span>');

    // Cross-linkable tokens wrapper
    const words = line.split(/[\s,\/()]+/);
    words.forEach(word => {
        const cleanWord = word.trim();
        const lowerWord = cleanWord.toLowerCase();
        
        const ignoreList = ['interface', 'vlan', 'router', 'ip', 'no', 'description', 'member', 'context', 'vrf', 'route-map', 'prefix-list', 'access-list', 'extended', 'standard', 'seq', 'permit', 'deny', 'shutdown', 'switchport', 'mode', 'access', 'trunk', 'allowed', 'channel-group', 'active', 'passive', 'auto', 'desirable', 'on', 'vpc', 'domain', 'username', 'privilege'];
        if (ignoreList.includes(lowerWord)) return;

        if (parser.tokenTargets[lowerWord]) {
            const escapedWord = escapeRegex(cleanWord);
            const regex = new RegExp(`\\b(${escapedWord})\\b`, 'g');
            html = html.replace(regex, `<span class="clickable-token" data-token="${lowerWord}">$1</span>`);
        }
    });

    return html;
}

// Populate Interface Summary Table Grid
let interfaceSortProp = 'name';
let interfaceSortAsc = true;

function renderInterfaceTable() {
    tableInterfacesBody.innerHTML = '';
    
    let list = Object.values(parser.interfaces);
    
    // Apply chip filters
    if (currentFilter === 'active') {
        list = list.filter(i => i.status === 'up');
    } else if (currentFilter === 'routed') {
        list = list.filter(i => i.mode === 'routed');
    } else if (currentFilter === 'trunk') {
        list = list.filter(i => i.mode === 'trunk');
    } else if (currentFilter === 'access') {
        list = list.filter(i => i.mode === 'access');
    } else if (currentFilter === 'shut') {
        list = list.filter(i => i.status === 'down');
    }

    interfaceCount.textContent = list.length;

    if (list.length === 0) {
        tableInterfacesBody.innerHTML = `<tr><td colspan="3" class="table-empty">Brak portów pasujących do filtra</td></tr>`;
        return;
    }

    // Sort list
    list.sort((a, b) => {
        let valA = a[interfaceSortProp];
        let valB = b[interfaceSortProp];

        if (interfaceSortProp === 'name') {
            return parser.compareInterfaceNames(a.name, b.name) * (interfaceSortAsc ? 1 : -1);
        }
        
        valA = String(valA || '').toLowerCase();
        valB = String(valB || '').toLowerCase();
        
        return valA.localeCompare(valB) * (interfaceSortAsc ? 1 : -1);
    });

    list.forEach(intf => {
        const row = document.createElement('tr');
        if (selectedElement && selectedElement.type === 'interface' && selectedElement.name.toLowerCase() === intf.name.toLowerCase()) {
            row.className = 'row-selected';
        }

        // 1. Port name & status badge dot
        const statusCircle = `<span class="interface-badge-status ${intf.status === 'up' ? 'status-up' : 'status-down'}"></span>`;
        const poTag = intf.channelGroup ? `<div class="intf-row-po">${escapeHtml(intf.channelGroup)}</div>` : '';
        const portCell = `<td>${statusCircle}<span class="intf-row-name">${escapeHtml(intf.name)}</span>${poTag}</td>`;

        // 2. IP / VRF
        let ipDisplay = '-';
        if (intf.ipAddress) {
            ipDisplay = `<div class="intf-ip-line"><span class="intf-ip-addr">${intf.ipAddress}</span> <span class="intf-ip-cidr">${intf.subnetMask}</span></div>`;
        }
        if (intf.vrf) {
            ipDisplay += `<div class="intf-row-vrf">VRF: ${escapeHtml(intf.vrf)}</div>`;
        }
        const ipCell = `<td><div class="intf-row-ip-container">${ipDisplay}</div></td>`;

        // 3. VLAN / Description (stacked)
        let modeBadge = '';
        if (intf.mode === 'access') {
            modeBadge = `<span class="badge-l2 badge-access">VLAN ${escapeHtml(intf.accessVlan)}</span>`;
        } else if (intf.mode === 'trunk') {
            const allowed = intf.trunkAllowedVlans.join(',');
            modeBadge = `<span class="badge-l2 badge-trunk" title="${escapeHtml(allowed)}">TRUNK (${allowed.length > 10 ? allowed.substring(0, 10) + '...' : allowed})</span>`;
        } else if (intf.mode === 'routed') {
            modeBadge = `<span class="badge-l2 badge-routed">Routed</span>`;
        } else {
            modeBadge = `<span class="badge-l2 badge-other">Inny</span>`;
        }

        const descDisplay = intf.description ? `<span class="intf-row-desc" title="${escapeHtml(intf.description)}">${escapeHtml(intf.description)}</span>` : '';
        const vlanCell = `<td><div class="intf-row-l2-container">${modeBadge}${descDisplay}</div></td>`;

        row.innerHTML = portCell + ipCell + vlanCell;

        row.addEventListener('click', () => {
            document.querySelectorAll('#tableInterfacesBody tr').forEach(r => r.classList.remove('row-selected'));
            row.classList.add('row-selected');
            scrollToLine(intf.startLine);
            selectLineElement(intf.startLine);
            inspectElement('interface', intf.name);
        });

        tableInterfacesBody.appendChild(row);
    });
}

function sortInterfacesTable(prop) {
    if (interfaceSortProp === prop) {
        interfaceSortAsc = !interfaceSortAsc;
    } else {
        interfaceSortProp = prop;
        interfaceSortAsc = true;
    }
    
    document.querySelectorAll('#tableInterfaces th').forEach(th => {
        let text = th.textContent.replace(/[↕↑↓]/g, '').trim();
        if (th.dataset.sort === prop) {
            th.innerHTML = `${text} ${interfaceSortAsc ? '↑' : '↓'}`;
        } else {
            th.innerHTML = `${text} ↕`;
        }
    });

    renderInterfaceTable();
}

// Smart Relationship Inspector
function inspectElement(type, name) {
    const cleanName = name.trim();
    const lowerName = cleanName.toLowerCase();
    selectedElement = { type, name: cleanName };

    btnClearInspector.style.display = 'inline-block';
    inspectorContent.innerHTML = '';

    const card = document.createElement('div');
    card.className = 'inspector-card';

    const makeLink = (token) => {
        return `<span class="inspector-link" onclick="handleTokenClick('${token.toLowerCase()}')">${escapeHtml(token)}</span>`;
    };

    if (type === 'interface') {
        const intf = parser.interfaces[cleanName] || Object.values(parser.interfaces).find(i => i.name.toLowerCase() === lowerName);
        if (!intf) {
            inspectorContent.innerHTML = `<div class="inspector-placeholder"><p>Nie znaleziono interfejsu ${escapeHtml(cleanName)}</p></div>`;
            return;
        }

        const refs = parser.relationMap[lowerName] || [];

        card.innerHTML = `
            <div class="inspector-title">Port: ${escapeHtml(intf.name)}</div>
            <div class="inspector-block">
                <span class="inspector-label">Status administracyjny:</span>
                <span class="inspector-value" style="color: ${intf.status === 'up' ? 'var(--color-success)' : 'var(--color-danger)'}; font-weight:bold;">
                    ${intf.status === 'up' ? 'ACTIVE (no shutdown)' : 'SHUTDOWN (disabled)'}
                </span>
            </div>
            <div class="inspector-block">
                <span class="inspector-label">Opis (Description):</span>
                <span class="inspector-value" style="color: var(--color-success); font-style: italic;">${escapeHtml(intf.description) || '(brak)'}</span>
            </div>
            <div class="inspector-block">
                <span class="inspector-label">Tryb (switchport):</span>
                <span class="inspector-value" style="font-weight: 500">${escapeHtml(intf.mode.toUpperCase())}</span>
            </div>
            ${intf.ipAddress ? `
            <div class="inspector-block">
                <span class="inspector-label">Adresacja IP:</span>
                <span class="inspector-value syntax-ip" style="font-weight:bold">${intf.ipAddress} ${intf.subnetMask}</span>
            </div>` : ''}
            ${intf.vrf ? `
            <div class="inspector-block">
                <span class="inspector-label">Przynależność do VRF:</span>
                <span class="inspector-value">${makeLink(intf.vrf)}</span>
            </div>` : ''}
            ${intf.mode === 'access' && intf.accessVlan ? `
            <div class="inspector-block">
                <span class="inspector-label">Access VLAN:</span>
                <span class="inspector-value">${makeLink(intf.accessVlan)}</span>
            </div>` : ''}
            ${intf.mode === 'trunk' && intf.trunkAllowedVlans.length > 0 ? `
            <div class="inspector-block">
                <span class="inspector-label">Dozwolone VLANy (Trunk):</span>
                <span class="inspector-value" style="word-break: break-all">${intf.trunkAllowedVlans.map(v => v.includes('-') || isNaN(v) ? v : makeLink(v)).join(',')}</span>
            </div>` : ''}
            ${intf.channelGroup ? `
            <div class="inspector-block">
                <span class="inspector-label">Członek port-channel:</span>
                <span class="inspector-value">${makeLink(intf.channelGroup)}</span>
            </div>` : ''}
            
            <div class="inspector-block">
                <span class="inspector-label">Użycie w innych sekcjach:</span>
                ${refs.length === 0 ? '<span class="inspector-value" style="color:var(--color-text-muted)">Brak odniesień</span>' : `
                <div class="inspector-links-list">
                    ${refs.map(r => `<div>Linia ${r.lineIndex + 1} w ${escapeHtml(r.sourceSection)}</div>`).join('')}
                </div>`}
            </div>
        `;
    } 
    else if (type === 'vlan') {
        const vlanId = cleanName.replace('vlan', '');
        const vlan = parser.vlans[vlanId];
        const refs = parser.relationMap[vlanId] || [];

        if (!vlan) {
            inspectorContent.innerHTML = `<div class="inspector-placeholder"><p>Brak globalnej definicji VLAN ${vlanId} (użycie na portach jest możliwe)</p></div>`;
            return;
        }

        card.innerHTML = `
            <div class="inspector-title">VLAN ${vlan.id}: ${escapeHtml(vlan.name)}</div>
            <div class="inspector-block">
                <span class="inspector-label">Lokalizacja definicji:</span>
                <span class="inspector-value">Linia ${vlan.startLine + 1}</span>
            </div>
            <div class="inspector-block">
                <span class="inspector-label">Aktywne porty członkowskie (${vlan.ports.length}):</span>
                ${vlan.ports.length === 0 ? '<span class="inspector-value" style="color:var(--color-text-muted)">Brak przypisanych interfejsów</span>' : `
                <div class="inspector-links-list">
                    ${vlan.ports.map(p => `<div>Port ${makeLink(p)} (${escapeHtml(parser.interfaces[p] ? parser.interfaces[p].mode : 'other')})</div>`).join('')}
                </div>`}
            </div>
            <div class="inspector-block">
                <span class="inspector-label">Wirtualny interfejs L3 (SVI):</span>
                <span class="inspector-value">
                    ${parser.interfaces['Vlan' + vlanId] ? makeLink('Vlan' + vlanId) : 
                      parser.interfaces['vlan' + vlanId] ? makeLink('vlan' + vlanId) : 
                      '<span style="color:var(--color-text-muted)">Brak interfejsu SVI (Vlan IP)</span>'}
                </span>
            </div>
        `;
    }
    else if (type === 'acl') {
        const acl = parser.acls[cleanName] || Object.values(parser.acls).find(a => a.name.toLowerCase() === lowerName);
        const refs = parser.relationMap[lowerName] || [];

        if (!acl) {
            inspectorContent.innerHTML = `<div class="inspector-placeholder"><p>Nie znaleziono definicji ACL: ${escapeHtml(cleanName)}</p></div>`;
            return;
        }

        card.innerHTML = `
            <div class="inspector-title">Lista ACL: ${escapeHtml(acl.name)} (${acl.type.toUpperCase()})</div>
            <div class="inspector-block">
                <span class="inspector-label">Definiowana od linii:</span>
                <span class="inspector-value">Linia ${acl.startLine + 1} (Liczba wpisów: ${acl.rules.length})</span>
            </div>
            <div class="inspector-block">
                <span class="inspector-label">Zastosowanie na portach (${refs.filter(r => r.sourceSection.startsWith('interface')).length}):</span>
                ${refs.filter(r => r.sourceSection.startsWith('interface')).length === 0 ? 
                  '<span class="inspector-value" style="color:var(--color-text-muted)">Nigdzie nie nałożona</span>' : `
                <div class="inspector-links-list">
                    ${refs.filter(r => r.sourceSection.startsWith('interface')).map(r => {
                        const intfName = r.sourceSection.substring('interface '.length);
                        return `<div>Port ${makeLink(intfName)} (${r.lineContent.trim()})</div>`;
                    }).join('')}
                </div>`}
            </div>
            <div class="inspector-block">
                <span class="inspector-label">Inne powiązania (np. route-map, line SSH):</span>
                ${refs.filter(r => !r.sourceSection.startsWith('interface')).length === 0 ? 
                  '<span class="inspector-value" style="color:var(--color-text-muted)">Brak innych odwołań</span>' : `
                <div class="inspector-links-list">
                    ${refs.filter(r => !r.sourceSection.startsWith('interface')).map(r => `<div>Sekcja ${escapeHtml(r.sourceSection)} (linia ${r.lineIndex + 1})</div>`).join('')}
                </div>`}
            </div>
        `;
    }
    else if (type === 'vrf') {
        const vrf = parser.vrfs[cleanName] || Object.values(parser.vrfs).find(v => v.name.toLowerCase() === lowerName);
        const refs = parser.relationMap[lowerName] || [];

        if (!vrf) {
            inspectorContent.innerHTML = `<div class="inspector-placeholder"><p>Brak definicji VRF: ${escapeHtml(cleanName)}</p></div>`;
            return;
        }

        card.innerHTML = `
            <div class="inspector-title">Wirtualny ruter VRF: ${escapeHtml(vrf.name)}</div>
            <div class="inspector-block">
                <span class="inspector-label">Definiowany w linii:</span>
                <span class="inspector-value">Linia ${vrf.startLine + 1}</span>
            </div>
            <div class="inspector-block">
                <span class="inspector-label">Członkowie interfejsów (${vrf.ports.length}):</span>
                ${vrf.ports.length === 0 ? '<span class="inspector-value" style="color:var(--color-text-muted)">Brak przypisanych portów</span>' : `
                <div class="inspector-links-list">
                    ${vrf.ports.map(p => `<div>Port ${makeLink(p)}</div>`).join('')}
                </div>`}
            </div>
        `;
    }
    else {
        // Generic inspector mapping
        const refs = parser.relationMap[lowerName] || [];
        const isKnownTarget = parser.tokenTargets[lowerName];

        card.innerHTML = `
            <div class="inspector-title">Obiekt: ${escapeHtml(cleanName)}</div>
            ${isKnownTarget ? `
            <div class="inspector-block">
                <span class="inspector-label">Typ elementu:</span>
                <span class="inspector-value">${escapeHtml(isKnownTarget.type.toUpperCase())}</span>
            </div>
            <div class="inspector-block">
                <span class="inspector-label">Przejdź do definicji:</span>
                <span class="inspector-value">Linia ${isKnownTarget.targetLineIndex + 1} (${makeLink(cleanName)})</span>
            </div>` : ''}
            <div class="inspector-block">
                <span class="inspector-label">Referencje (Użycie w pliku):</span>
                ${refs.length === 0 ? '<span class="inspector-value" style="color:var(--color-text-muted)">Brak referencji</span>' : `
                <div class="inspector-links-list">
                    ${refs.map(r => `<div>[Linia ${r.lineIndex + 1}] w sekcji ${escapeHtml(r.sourceSection)}</div>`).join('')}
                </div>`}
            </div>
        `;
    }

    inspectorContent.appendChild(card);
}

function resetInspector() {
    selectedElement = null;
    btnClearInspector.style.display = 'none';
    inspectorContent.innerHTML = `
        <div class="inspector-placeholder">
            <p>Kliknij element w konfiguracji (port, VLAN, ACL, VRF, Route-map, static route itp.), aby zbadać powiązania.</p>
        </div>
    `;
    document.querySelectorAll('#tableInterfacesBody tr').forEach(r => r.classList.remove('row-selected'));
}

// Intelligent global search matching whole sections
function handleSearch() {
    const query = inputSearch.value.trim();
    
    if (!query) {
        searchClear.style.display = 'none';
        searchResultsInfo.textContent = '';
        renderConfigView();
        return;
    }

    searchClear.style.display = 'block';

    const isRegex = chkRegex.checked;
    const isSectionExtraction = chkExtractSection.checked;

    let regex = null;
    if (isRegex) {
        try {
            regex = new RegExp(query, 'i');
        } catch (e) {
            searchResultsInfo.textContent = 'Błędny format regex';
            return;
        }
    } else {
        regex = new RegExp(escapeRegex(query), 'i');
    }

    if (isSectionExtraction) {
        const matchedSections = [];
        const filteredLines = [];

        parser.sections.forEach(sec => {
            const hasMatch = sec.content.some(line => regex.test(line));
            if (hasMatch) {
                matchedSections.push(sec);
            }
        });

        if (matchedSections.length === 0) {
            searchResultsInfo.textContent = 'Brak sekcji pasujących do kryterium';
            renderConfigView([]);
            return;
        }

        matchedSections.forEach((sec, idx) => {
            if (idx > 0) {
                filteredLines.push({
                    text: '! ------------------ [Sekcja ukryta] ------------------ !',
                    originalIdx: sec.startLine - 1
                });
            }

            for (let i = sec.startLine; i <= sec.endLine; i++) {
                filteredLines.push({
                    text: parser.rawLines[i],
                    originalIdx: i
                });
            }
        });

        searchResultsInfo.textContent = `Pokazuję ${matchedSections.length} sekcji`;
        renderConfigView(filteredLines);

    } else {
        let matchesCount = 0;
        let firstMatchLineIdx = -1;

        const renderedLines = parser.rawLines.map((line, idx) => {
            const hasMatch = regex.test(line);
            if (hasMatch) {
                matchesCount++;
                if (firstMatchLineIdx === -1) firstMatchLineIdx = idx;
            }
            return { text: line, originalIdx: idx };
        });

        searchResultsInfo.textContent = `Znaleziono ${matchesCount} linii`;
        renderConfigView(renderedLines);

        if (firstMatchLineIdx !== -1) {
            scrollToLine(firstMatchLineIdx);
            selectLineElement(firstMatchLineIdx);
        }
    }
}

// Side-by-side Configuration Compare Diff
function compareConfigurations(secondText, secondFilename) {
    diffLeftTitle.textContent = currentFileName;
    diffRightTitle.textContent = secondFilename;

    const linesLeft = parser.rawLines;
    const linesRight = secondText.split(/\r?\n/);

    const diff = computeLineDiff(linesLeft, linesRight);

    let htmlLeft = '';
    let htmlRight = '';
    let changeCount = 0;

    diff.forEach(item => {
        const leftLine = item.left !== null ? escapeHtml(item.left) : '';
        const rightLine = item.right !== null ? escapeHtml(item.right) : '';

        let leftClass = 'diff-line';
        let rightClass = 'diff-line';

        if (item.type === 'added') {
            rightClass += ' diff-added';
            changeCount++;
        } else if (item.type === 'removed') {
            leftClass += ' diff-removed';
            changeCount++;
        } else if (item.type === 'changed') {
            leftClass += ' diff-removed';
            rightClass += ' diff-added';
            changeCount++;
        }

        htmlLeft += `<div class="${leftClass}">${leftLine}</div>`;
        htmlRight += `<div class="${rightClass}">${rightLine}</div>`;
    });

    diffLeftContent.innerHTML = htmlLeft;
    diffRightContent.innerHTML = htmlRight;

    diffEmptyState.classList.add('hidden');
    diffViewWrapper.classList.remove('hidden');
    diffStats.textContent = `Znaleziono ${changeCount} zmian (linii)`;
}

function computeLineDiff(leftArr, rightArr) {
    const diff = [];
    let i = 0;
    let j = 0;

    while (i < leftArr.length || j < rightArr.length) {
        if (i < leftArr.length && j < rightArr.length) {
            if (leftArr[i] === rightArr[j]) {
                diff.push({ type: 'equal', left: leftArr[i], right: rightArr[j] });
                i++;
                j++;
            } else {
                let foundMatch = false;
                const lookAheadLimit = 35;

                for (let k = 1; k < lookAheadLimit; k++) {
                    if (i + k < leftArr.length && leftArr[i + k] === rightArr[j]) {
                        for (let x = 0; x < k; x++) {
                            diff.push({ type: 'removed', left: leftArr[i + x], right: null });
                        }
                        i += k;
                        foundMatch = true;
                        break;
                    }
                    if (j + k < rightArr.length && leftArr[i] === rightArr[j + k]) {
                        for (let x = 0; x < k; x++) {
                            diff.push({ type: 'added', left: null, right: rightArr[j + x] });
                        }
                        j += k;
                        foundMatch = true;
                        break;
                    }
                }

                if (!foundMatch) {
                    diff.push({ type: 'changed', left: leftArr[i], right: rightArr[j] });
                    i++;
                    j++;
                }
            }
        } else if (i < leftArr.length) {
            diff.push({ type: 'removed', left: leftArr[i], right: null });
            i++;
        } else if (j < rightArr.length) {
            diff.push({ type: 'added', left: null, right: rightArr[j] });
            j++;
        }
    }

    return diff;
}

function resetDiffView() {
    txtPasteCompare.value = '';
    diffViewWrapper.classList.add('hidden');
    diffEmptyState.classList.remove('hidden');
    diffStats.textContent = 'Znaleziono: 0 zmian';
}

function handleCopyVisibleText() {
    const lines = [];
    codeContent.querySelectorAll('.code-line').forEach(el => {
        lines.push(el.textContent);
    });
    const textToCopy = lines.join('\n');
    
    navigator.clipboard.writeText(textToCopy).then(() => {
        const btn = document.getElementById('btnCopyView');
        const oldText = btn.textContent;
        btn.textContent = 'Skopiowano!';
        setTimeout(() => {
            btn.textContent = oldText;
        }, 1500);
    });
}

// Helpers
function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

function escapeHtml(text) {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function escapeRegex(string) {
    return string.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
}
