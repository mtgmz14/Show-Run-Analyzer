/**
 * Cisco Show Run Analyzer - Configuration Parser (Refactored)
 * Parses IOS/IOS-XE (Catalyst) and NX-OS (Nexus) running-config files.
 */

function maskToCidr(mask) {
    if (!mask) return '';
    const cleanMask = mask.trim();
    if (cleanMask.startsWith('/')) return cleanMask;

    const lookup = {
        '255.255.255.255': '/32', '255.255.255.254': '/31', '255.255.255.252': '/30', '255.255.255.248': '/29',
        '255.255.255.240': '/28', '255.255.255.224': '/27', '255.255.255.192': '/26', '255.255.255.128': '/25',
        '255.255.255.0': '/24', '255.255.254.0': '/23', '255.255.252.0': '/22', '255.255.248.0': '/21',
        '255.255.240.0': '/20', '255.255.224.0': '/19', '255.255.192.0': '/18', '255.255.128.0': '/17',
        '255.255.0.0': '/16', '255.254.0.0': '/15', '255.252.0.0': '/14', '255.248.0.0': '/13',
        '255.240.0.0': '/12', '255.224.0.0': '/11', '255.192.0.0': '/10', '255.128.0.0': '/9',
        '255.0.0.0': '/8', '254.0.0.0': '/7', '252.0.0.0': '/6', '248.0.0.0': '/5',
        '240.0.0.0': '/4', '224.0.0.0': '/3', '192.0.0.0': '/2', '128.0.0.0': '/1',
        '0.0.0.0': '/0'
    };

    if (lookup[cleanMask]) return lookup[cleanMask];

    const parts = cleanMask.split('.');
    if (parts.length !== 4) return '';
    let cidr = 0;
    for (let part of parts) {
        let octet = parseInt(part, 10);
        if (isNaN(octet)) return '';
        while (octet > 0) {
            if (octet & 1) cidr++;
            octet = octet >> 1;
        }
    }
    return '/' + cidr;
}

class ConfigParser {
    constructor() {
        this.reset();
    }

    reset() {
        this.rawLines = [];
        this.platform = 'Unknown';
        this.sections = []; // Array of { id, title, startLine, endLine, type, content: [] }
        this.interfaces = {}; // name -> details
        this.vlans = {}; // id -> details
        this.acls = {}; // name -> details
        this.vrfs = {}; // name -> details
        this.routeMaps = {}; // name -> details
        this.prefixLists = {}; // name -> details
        
        // Lookup indices
        this.lineSectionMap = []; // index in rawLines -> section index
        this.tokenTargets = {}; // token -> { type, targetLineIndex, sectionId }
        this.relationMap = {}; // token -> list of { type, name, lineIndex }
    }

    parse(rawText) {
        this.reset();
        if (!rawText) return this;

        // Split by lines
        this.rawLines = rawText.split(/\r?\n/);
        
        // 1. Detect platform
        this.platform = this.detectPlatform();

        // 2. Parse Hierarchical Sections
        this.extractSections();

        // 3. Parse specific components
        this.parseInterfaces();
        this.parseVlans();
        this.parseVrfs();
        this.parseAcls();
        this.parseRouteMapsAndPrefixLists();

        // 4. Build Cross-References
        this.buildCrossReferences();

        return this;
    }

    detectPlatform() {
        let isNexus = false;
        let isCatalyst = false;

        const limit = Math.min(this.rawLines.length, 120);
        for (let i = 0; i < limit; i++) {
            const line = this.rawLines[i].toLowerCase();
            if (line.includes('nx-os') || 
                line.includes('nexus') || 
                line.startsWith('feature ') || 
                line.startsWith('vrf context ') ||
                line.includes('command: show running-config')) {
                isNexus = true;
                break;
            }
            if (line.includes('ios-xe') || 
                line.includes('catalyst') || 
                line.startsWith('version 12.') || 
                line.startsWith('version 15.') || 
                line.startsWith('ip vrf ') || 
                line.includes('cisco ws-') ||
                line.includes('boot system flash')) {
                isCatalyst = true;
            }
        }

        if (isNexus) return 'Nexus';
        if (isCatalyst) return 'Catalyst';
        return 'Unknown';
    }

    extractSections() {
        let currentSection = {
            id: 'global-0',
            title: 'Global Configuration',
            startLine: 0,
            endLine: 0,
            type: 'global',
            content: []
        };
        
        this.sections.push(currentSection);
        this.lineSectionMap = new Array(this.rawLines.length).fill(0);

        let sectionCounter = 1;

        // Helper to check if line starts a new main section
        const getSectionType = (line) => {
            const trimmed = line.trim();
            if (line.startsWith(' ') || line.startsWith('\t') || trimmed === '!' || trimmed === '') {
                return null;
            }
            
            // Interfaces & VLANs
            if (line.startsWith('interface ')) return 'interface';
            if (line.startsWith('vlan ')) return 'vlan';
            
            // Access lists & Prefix lists
            if (line.startsWith('ip access-list ') || line.startsWith('ipv6 access-list ') || line.startsWith('mac access-list ') || /^access-list \d+ /.test(line)) return 'acl';
            if (line.startsWith('ip prefix-list ') || line.startsWith('ipv6 prefix-list ')) return 'prefix-list';
            if (line.startsWith('route-map ')) return 'route-map';

            // VRFs
            if (line.startsWith('ip vrf ') || line.startsWith('vrf context ')) return 'vrf';

            // Routing
            if (line.startsWith('router bgp ')) return 'routing-bgp';
            if (line.startsWith('router ospf ')) return 'routing-ospf';
            if (line.startsWith('router eigrp ')) return 'routing-eigrp';
            if (line.startsWith('router rip') || line.startsWith('router ospfv3 ')) return 'routing-other';
            if (line.startsWith('ip route ') || line.startsWith('ipv6 route ')) return 'routing-static';
            
            // Users, vPC, VSS
            if (line.startsWith('username ')) return 'username';
            if (line.startsWith('vpc domain ')) return 'vpc';
            if (line.startsWith('switch virtual domain ') || line.startsWith('switch_virtual')) return 'vss';

            // Multicast
            if (line.startsWith('ip pim ') || line.startsWith('ipv6 pim ') || line.startsWith('ip igmp ') || line.startsWith('ip multicast-routing') || line.startsWith('pim ')) return 'multicast';
            
            // System management & AAA
            if (line.startsWith('snmp-server ')) return 'snmp';
            if (line.startsWith('ntp ')) return 'ntp';
            if (line.startsWith('logging ')) return 'logging';
            if (line.startsWith('aaa ') || line.startsWith('tacacs-server ') || line.startsWith('radius-server ') || line.startsWith('tacacs ') || line.startsWith('radius ')) return 'aaa';

            // Other structural
            if (line.startsWith('line ')) return 'line';
            if (line.startsWith('class-map ')) return 'class-map';
            if (line.startsWith('policy-map ')) return 'policy-map';
            
            return null;
        };

        for (let i = 0; i < this.rawLines.length; i++) {
            const line = this.rawLines[i];
            const sectionType = getSectionType(line);

            if (sectionType) {
                // Terminate current section
                currentSection.endLine = i - 1;
                
                // Create new section
                currentSection = {
                    id: `sec-${sectionCounter++}`,
                    title: line.trim(),
                    startLine: i,
                    endLine: i,
                    type: sectionType,
                    content: [line]
                };
                this.sections.push(currentSection);
            } else {
                currentSection.content.push(line);
                currentSection.endLine = i;
            }
            this.lineSectionMap[i] = this.sections.length - 1;
        }
    }

    parseInterfaces() {
        this.sections.forEach(sec => {
            if (sec.type !== 'interface') return;

            const name = sec.title.substring('interface '.length).trim();
            const details = {
                name: name,
                description: '',
                ipAddress: '',
                subnetMask: '',
                ipv6Addresses: [],
                status: 'up',
                mode: 'other', 
                accessVlan: '',
                trunkAllowedVlans: [],
                vrf: '',
                channelGroup: '',
                sectionId: sec.id,
                startLine: sec.startLine
            };

            let hasSwitchport = false;
            let switchportAccessVlan = '';
            let switchportTrunkVlans = [];
            let isNoSwitchport = false;

            sec.content.forEach(line => {
                const trimmed = line.trim();
                const lower = trimmed.toLowerCase();

                if (lower.startsWith('description ')) {
                    details.description = trimmed.substring('description '.length).trim();
                }
                
                if (lower === 'shutdown') {
                    details.status = 'down';
                }

                if (lower.startsWith('ip address ')) {
                    const parts = trimmed.substring('ip address '.length).split(/\s+/);
                    if (parts[0]) {
                        if (parts[0].includes('/')) {
                            const [ip, cidr] = parts[0].split('/');
                            details.ipAddress = ip;
                            details.subnetMask = '/' + cidr;
                        } else {
                            details.ipAddress = parts[0];
                             if (parts[1] && parts[1].match(/^\d+\./)) {
                                 details.subnetMask = maskToCidr(parts[1]);
                             }
                        }
                    }
                }

                if (lower.startsWith('ipv6 address ')) {
                    const match = trimmed.match(/ipv6 address\s+([0-9a-fA-F:]+(\/\d+)?)/);
                    if (match && match[1]) {
                        details.ipv6Addresses.push(match[1]);
                    }
                }

                if (lower.startsWith('ip vrf forwarding ')) {
                    details.vrf = trimmed.substring('ip vrf forwarding '.length).trim();
                } else if (lower.startsWith('vrf forwarding ')) {
                    details.vrf = trimmed.substring('vrf forwarding '.length).trim();
                } else if (lower.startsWith('vrf member ')) {
                    details.vrf = trimmed.substring('vrf member '.length).trim();
                }

                if (lower === 'switchport') {
                    hasSwitchport = true;
                }
                if (lower === 'no switchport') {
                    isNoSwitchport = true;
                }

                if (lower.startsWith('switchport mode trunk')) {
                    details.mode = 'trunk';
                    hasSwitchport = true;
                } else if (lower.startsWith('switchport mode access')) {
                    details.mode = 'access';
                    hasSwitchport = true;
                }

                if (lower.startsWith('switchport access vlan ')) {
                    switchportAccessVlan = trimmed.substring('switchport access vlan '.length).trim();
                    hasSwitchport = true;
                }

                if (lower.startsWith('switchport trunk allowed vlan ')) {
                    const vlansRaw = trimmed.substring('switchport trunk allowed vlan '.length).replace('add', '').replace('remove', '').trim();
                    switchportTrunkVlans = vlansRaw.split(',');
                    hasSwitchport = true;
                }

                if (lower.startsWith('channel-group ')) {
                    const match = trimmed.match(/channel-group\s+(\d+)/);
                    if (match) {
                        details.channelGroup = 'Port-channel' + match[1];
                    }
                }
            });

            // Infer operational mode
            const isVlanSVI = name.toLowerCase().startsWith('vlan');
            const isLoopback = name.toLowerCase().startsWith('loopback');
            const isSubInterface = name.includes('.');

            if (isNoSwitchport || details.ipAddress || isVlanSVI || isLoopback || isSubInterface) {
                if (!hasSwitchport) {
                    details.mode = 'routed';
                }
            }
            
            if (details.mode === 'other') {
                if (switchportAccessVlan || hasSwitchport) {
                    details.mode = 'access';
                } else if (this.platform === 'Catalyst' && !isNoSwitchport && !isVlanSVI && !isLoopback) {
                    details.mode = 'access';
                }
            }

            if (details.mode === 'access') {
                details.accessVlan = switchportAccessVlan || '1';
            } else if (details.mode === 'trunk') {
                details.trunkAllowedVlans = switchportTrunkVlans.length > 0 ? switchportTrunkVlans : ['all'];
            }

            this.interfaces[name] = details;
            
            this.tokenTargets[name.toLowerCase()] = {
                type: 'interface',
                targetLineIndex: sec.startLine,
                sectionId: sec.id
            };
        });
    }

    parseVlans() {
        this.sections.forEach(sec => {
            if (sec.type !== 'vlan') return;

            const vlanId = sec.title.substring('vlan '.length).trim();
            if (!vlanId.match(/^\d+$/)) return;

            const details = {
                id: vlanId,
                name: 'VLAN' + vlanId.padStart(4, '0'),
                sectionId: sec.id,
                startLine: sec.startLine,
                ports: []
            };

            sec.content.forEach(line => {
                const trimmed = line.trim();
                if (trimmed.toLowerCase().startsWith('name ')) {
                    details.name = trimmed.substring('name '.length).trim();
                }
            });

            this.vlans[vlanId] = details;
            
            this.tokenTargets[`vlan${vlanId}`] = {
                type: 'vlan',
                targetLineIndex: sec.startLine,
                sectionId: sec.id
            };
            this.tokenTargets[vlanId] = {
                type: 'vlan',
                targetLineIndex: sec.startLine,
                sectionId: sec.id
            };
        });

        // Map interfaces to VLANs
        Object.values(this.interfaces).forEach(intf => {
            if (intf.mode === 'access' && intf.accessVlan) {
                if (this.vlans[intf.accessVlan]) {
                    this.vlans[intf.accessVlan].ports.push(intf.name);
                }
            } else if (intf.mode === 'trunk') {
                intf.trunkAllowedVlans.forEach(vlanStr => {
                    if (vlanStr.includes('-')) {
                        const [start, end] = vlanStr.split('-').map(Number);
                        for (let v = start; v <= end; v++) {
                            if (this.vlans[v]) this.vlans[v].ports.push(intf.name);
                        }
                    } else if (vlanStr !== 'all' && vlanStr !== 'except' && this.vlans[vlanStr]) {
                        this.vlans[vlanStr].ports.push(intf.name);
                    }
                });
            }
        });
    }

    parseVrfs() {
        this.sections.forEach(sec => {
            if (sec.type !== 'vrf') return;

            let vrfName = '';
            if (sec.title.startsWith('ip vrf ')) {
                vrfName = sec.title.substring('ip vrf '.length).trim();
            } else if (sec.title.startsWith('vrf context ')) {
                vrfName = sec.title.substring('vrf context '.length).trim();
            }

            if (!vrfName) return;

            const details = {
                name: vrfName,
                sectionId: sec.id,
                startLine: sec.startLine,
                ports: []
            };

            this.vrfs[vrfName] = details;
            this.tokenTargets[vrfName.toLowerCase()] = {
                type: 'vrf',
                targetLineIndex: sec.startLine,
                sectionId: sec.id
            };
        });

        Object.values(this.interfaces).forEach(intf => {
            if (intf.vrf && this.vrfs[intf.vrf]) {
                this.vrfs[intf.vrf].ports.push(intf.name);
            }
        });
    }

    parseAcls() {
        this.sections.forEach(sec => {
            if (sec.type !== 'acl') return;

            let aclName = '';
            let aclType = 'ip';
            
            if (sec.title.startsWith('ip access-list ')) {
                const parts = sec.title.substring('ip access-list '.length).split(/\s+/);
                aclType = parts[0]; 
                aclName = parts[1];
            } else if (sec.title.startsWith('ipv6 access-list ')) {
                aclName = sec.title.substring('ipv6 access-list '.length).trim();
                aclType = 'ipv6';
            } else if (sec.title.startsWith('mac access-list ')) {
                const parts = sec.title.substring('mac access-list '.length).split(/\s+/);
                aclType = parts[0] === 'extended' ? 'mac-extended' : 'mac';
                aclName = parts[parts.length - 1];
            } else if (sec.title.startsWith('access-list ')) {
                const match = sec.title.match(/^access-list\s+(\d+)/);
                if (match) {
                    aclName = match[1];
                    aclType = (Number(aclName) >= 100 && Number(aclName) <= 199) || (Number(aclName) >= 2000 && Number(aclName) <= 2699) ? 'extended' : 'standard';
                }
            }

            if (!aclName) return;

            const details = {
                name: aclName,
                type: aclType,
                sectionId: sec.id,
                startLine: sec.startLine,
                rules: sec.content.filter(line => !line.trim().startsWith('!') && line.trim() !== '')
            };

            this.acls[aclName] = details;
            this.tokenTargets[aclName.toLowerCase()] = {
                type: 'acl',
                targetLineIndex: sec.startLine,
                sectionId: sec.id
            };
        });
    }

    parseRouteMapsAndPrefixLists() {
        this.sections.forEach(sec => {
            if (sec.type === 'route-map') {
                const parts = sec.title.substring('route-map '.length).split(/\s+/);
                const rmName = parts[0];
                
                if (!rmName) return;

                if (!this.routeMaps[rmName]) {
                    this.routeMaps[rmName] = {
                        name: rmName,
                        sections: [],
                        startLine: sec.startLine
                    };
                }
                this.routeMaps[rmName].sections.push(sec.id);
                this.tokenTargets[rmName.toLowerCase()] = {
                    type: 'route-map',
                    targetLineIndex: this.routeMaps[rmName].startLine,
                    sectionId: sec.id
                };
            } else if (sec.type === 'prefix-list') {
                const prefixKeyword = sec.title.startsWith('ip prefix-list ') ? 'ip prefix-list ' : 'ipv6 prefix-list ';
                const name = sec.title.substring(prefixKeyword.length).split(/\s+/)[0];
                
                if (!name) return;

                if (!this.prefixLists[name]) {
                    this.prefixLists[name] = {
                        name: name,
                        type: prefixKeyword.trim(),
                        startLine: sec.startLine,
                        sectionId: sec.id
                    };
                }
                this.tokenTargets[name.toLowerCase()] = {
                    type: 'prefix-list',
                    targetLineIndex: sec.startLine,
                    sectionId: sec.id
                };
            }
        });
    }

    buildCrossReferences() {
        for (let lineIndex = 0; lineIndex < this.rawLines.length; lineIndex++) {
            const line = this.rawLines[lineIndex];
            const trimmed = line.trim();
            const lower = trimmed.toLowerCase();
            const currentSectionIdx = this.lineSectionMap[lineIndex];
            const section = this.sections[currentSectionIdx];

            if (section.startLine === lineIndex && section.type !== 'global') {
                continue;
            }

            const addRelation = (token, type) => {
                const cleanToken = token.trim();
                const lowerToken = cleanToken.toLowerCase();
                if (!this.relationMap[lowerToken]) {
                    this.relationMap[lowerToken] = [];
                }
                if (!this.relationMap[lowerToken].some(r => r.lineIndex === lineIndex)) {
                    this.relationMap[lowerToken].push({
                        type: type,
                        sourceSection: section.title,
                        lineIndex: lineIndex,
                        lineContent: line
                    });
                }
            };

            // 1. ACL matches
            let aclMatch = lower.match(/(?:access-group|traffic-filter|filter-list|ip access-class)\s+(\S+)/);
            if (aclMatch && aclMatch[1]) {
                addRelation(aclMatch[1], 'acl');
            }

            // 2. VLAN matches
            let vlanMatch = lower.match(/vlan\s+(\d+)/);
            if (vlanMatch && vlanMatch[1]) {
                if (lower.includes('switchport')) {
                    addRelation(vlanMatch[1], 'vlan');
                }
            }
            if (lower.includes('switchport trunk allowed vlan')) {
                const vlanString = trimmed.substring(trimmed.indexOf('vlan') + 4).trim();
                const parts = vlanString.split(',');
                parts.forEach(part => {
                    if (part.includes('-')) {
                        const [start, end] = part.split('-').map(Number);
                        for (let v = start; v <= end; v++) {
                            addRelation(String(v), 'vlan');
                        }
                    } else if (part.match(/^\d+$/)) {
                        addRelation(part, 'vlan');
                    }
                });
            }

            // 3. VRF matches
            let vrfMatch = lower.match(/(?:vrf\s+forwarding|vrf\s+member|ip\s+vrf\s+forwarding)\s+(\S+)/);
            if (vrfMatch && vrfMatch[1]) {
                addRelation(vrfMatch[1], 'vrf');
            }

            // 4. Route Maps
            let rmMatch = lower.match(/route-map\s+(\S+)/);
            if (rmMatch && rmMatch[1]) {
                addRelation(rmMatch[1], 'route-map');
            }

            // 5. Prefix Lists
            let plMatch = lower.match(/prefix-list\s+(\S+)/);
            if (plMatch && plMatch[1]) {
                addRelation(plMatch[1], 'prefix-list');
            }

            // 6. Channel Group -> Port-Channel
            let pcMatch = lower.match(/channel-group\s+(\d+)/);
            if (pcMatch && pcMatch[1]) {
                addRelation('Port-channel' + pcMatch[1], 'interface');
            }

            // 7. Interfaces referenced elsewhere
            let interfaceMatch = lower.match(/(?:track\s+\d+\s+interface|source-interface|member-interface)\s+(\S+)/);
            if (interfaceMatch && interfaceMatch[1]) {
                addRelation(interfaceMatch[1], 'interface');
            }
        }
    }

    // Returns structural outline metadata for UI tree builder
    getOutline() {
        const groups = {
            'username': { name: 'Konta użytkowników', type: 'username', items: [] },
            'vpc': { name: 'Konfiguracja vPC', type: 'vpc', items: [] },
            'vss': { name: 'Konfiguracja VSS', type: 'vss', items: [] },
            'interface': { name: 'Interfejsy', type: 'interface', items: [] },
            'vlan': { name: 'VLANy', type: 'vlan', items: [] },
            'vrf': { name: 'Konteksty VRF', type: 'vrf', items: [] },
            'acl': { name: 'Listy ACL', type: 'acl', items: [] },
            
            // Separated routing
            'routing-bgp': { name: 'Protokół BGP', type: 'routing-bgp', items: [] },
            'routing-ospf': { name: 'Protokół OSPF', type: 'routing-ospf', items: [] },
            'routing-eigrp': { name: 'Protokół EIGRP', type: 'routing-eigrp', items: [] },
            'routing-other': { name: 'Inny Routing', type: 'routing-other', items: [] },
            'routing-static': { name: 'Trasy statyczne', type: 'routing-static', items: [] },
            
            'route-map': { name: 'Route Mapy', type: 'route-map', items: [] },
            'prefix-list': { name: 'Prefix Listy', type: 'prefix-list', items: [] },
            'multicast': { name: 'Multicast (PIM/IGMP)', type: 'multicast', items: [] },
            'snmp': { name: 'Zarządzanie SNMP', type: 'snmp', items: [] },
            'ntp': { name: 'Czas NTP', type: 'ntp', items: [] },
            'logging': { name: 'Logowanie (Logging)', type: 'logging', items: [] },
            'aaa': { name: 'Zabezpieczenia AAA', type: 'aaa', items: [] }
        };

        // Track single jump categories to only add them once
        const singleJumpAdded = {};
        const singleJumpCategories = ['vpc', 'vss', 'routing-static', 'multicast', 'snmp', 'ntp', 'logging', 'aaa'];

        this.sections.forEach(sec => {
            const groupKey = sec.type;
            if (!groups[groupKey]) return;

            let displayTitle = sec.title;
            let tag = '';

            // Handle virtual single-jump categories to avoid outline clutter
            if (singleJumpCategories.includes(groupKey)) {
                if (singleJumpAdded[groupKey]) return; // Skip additions after first item
                
                singleJumpAdded[groupKey] = true;
                displayTitle = groups[groupKey].name;

                // Count lines inside these combined sections for context
                let totalLines = 0;
                this.sections.forEach(s => {
                    if (s.type === groupKey) {
                        totalLines += s.content.length;
                    }
                });
                tag = totalLines + ' linii';

                groups[groupKey].items.push({
                    id: sec.id,
                    title: displayTitle,
                    startLine: sec.startLine,
                    tag: tag
                });
                return;
            }

            // Normal individual items
            switch(sec.type) {
                case 'interface':
                    displayTitle = sec.title.substring('interface '.length);
                    if (this.interfaces[displayTitle]) {
                        const intf = this.interfaces[displayTitle];
                        if (intf.status === 'down') tag = 'shut';
                        else if (intf.mode === 'routed') tag = intf.ipAddress ? 'routed' : 'no-ip';
                        else if (intf.mode === 'trunk') tag = 'trunk';
                        else if (intf.mode === 'access') tag = 'vlan ' + intf.accessVlan;
                    }
                    break;
                case 'vlan':
                    const vlanId = sec.title.substring('vlan '.length);
                    displayTitle = `Vlan ${vlanId}`;
                    if (this.vlans[vlanId]) {
                        displayTitle += ` (${this.vlans[vlanId].name})`;
                        tag = this.vlans[vlanId].ports.length + ' porty';
                    }
                    break;
                case 'vrf':
                    displayTitle = sec.title.replace('ip vrf ', '').replace('vrf context ', '');
                    if (this.vrfs[displayTitle]) {
                        tag = this.vrfs[displayTitle].ports.length + ' porty';
                    }
                    break;
                case 'acl':
                    displayTitle = sec.title.replace('ip access-list extended ', '').replace('ip access-list standard ', '').replace('ip access-list ', '').replace('access-list ', 'ACL ');
                    const aclCleanName = displayTitle.replace('ACL ', '').split(' ')[0];
                    if (this.acls[aclCleanName]) {
                        tag = this.acls[aclCleanName].type;
                    }
                    break;
                case 'route-map':
                    displayTitle = sec.title.substring('route-map '.length);
                    break;
                case 'prefix-list':
                    displayTitle = sec.title.replace('ip prefix-list ', '').replace('ipv6 prefix-list ', '');
                    break;
                case 'username':
                    // e.g. username admin privilege 15 ... -> User: admin
                    const userMatch = sec.title.match(/^username\s+(\S+)/);
                    if (userMatch && userMatch[1]) {
                        displayTitle = `Użytkownik: ${userMatch[1]}`;
                        const privMatch = sec.title.match(/privilege\s+(\d+)/);
                        if (privMatch && privMatch[1]) {
                            tag = 'priv ' + privMatch[1];
                        }
                    }
                    break;
                case 'routing-bgp':
                    const bgpMatch = sec.title.match(/router bgp\s+(\d+)/);
                    displayTitle = bgpMatch ? `BGP AS ${bgpMatch[1]}` : 'BGP Routing';
                    break;
                case 'routing-ospf':
                    const ospfMatch = sec.title.match(/router ospf\s+(\S+)/);
                    displayTitle = ospfMatch ? `OSPF Instancja ${ospfMatch[1]}` : 'OSPF Routing';
                    break;
                case 'routing-eigrp':
                    const eigrpMatch = sec.title.match(/router eigrp\s+(\S+)/);
                    displayTitle = eigrpMatch ? `EIGRP AS ${eigrpMatch[1]}` : 'EIGRP Routing';
                    break;
                case 'routing-other':
                    displayTitle = sec.title;
                    break;
            }

            // Route maps duplicate prevention
            if (sec.type === 'route-map') {
                const rmapName = displayTitle.split(' ')[0];
                if (groups[groupKey].items.some(it => it.title.startsWith(rmapName))) {
                    return;
                }
                displayTitle = rmapName;
            }

            groups[groupKey].items.push({
                id: sec.id,
                title: displayTitle,
                startLine: sec.startLine,
                tag: tag
            });
        });

        // Return array of groups that contain at least one item
        return Object.values(groups)
            .filter(group => group.items.length > 0)
            .map(group => ({
                name: group.name,
                type: group.type,
                items: group.items.sort((a,b) => {
                    if (group.type === 'interface') {
                        return this.compareInterfaceNames(a.title, b.title);
                    }
                    if (group.type === 'vlan') {
                        const aNum = parseInt(a.title.match(/\d+/));
                        const bNum = parseInt(b.title.match(/\d+/));
                        return aNum - bNum;
                    }
                    return a.title.localeCompare(b.title);
                })
            }));
    }

    compareInterfaceNames(a, b) {
        const getParts = (str) => {
            const match = str.match(/^([a-zA-Z\-]+)(.*)$/);
            if (!match) return [str, []];
            const type = match[1];
            const numbers = match[2].split(/[\/\.]/).map(Number);
            return [type, numbers];
        };

        const [aType, aNums] = getParts(a);
        const [bType, bNums] = getParts(b);

        if (aType !== bType) {
            return aType.localeCompare(bType);
        }

        for (let i = 0; i < Math.max(aNums.length, bNums.length); i++) {
            if (aNums[i] === undefined) return -1;
            if (bNums[i] === undefined) return 1;
            if (aNums[i] !== bNums[i]) {
                return aNums[i] - bNums[i];
            }
        }
        return 0;
    }
}
window.ConfigParser = ConfigParser; // Expose globally for app.js
