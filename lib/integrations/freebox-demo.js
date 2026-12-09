// Réponses de l'API Freebox OS d'une Freebox Pop fictive (démo et tests).
const now = () => Math.floor(Date.now() / 1000);

const host = (id, name, type, vendor, mac, ip, { link = 'wifi', band = '5g', signal = -52, active = true, ago = 30, v6 } = {}) => ({
  id: `ether-${mac}`, primary_name: name, host_type: type, vendor_name: vendor, active, reachable: active,
  l2ident: { id: mac, type: 'mac_address' },
  l3connectivities: [{ addr: ip, af: 'ipv4', active }, ...(v6 ? [{ addr: v6, af: 'ipv6', active }, { addr: 'fe80::1', af: 'ipv6', active }] : [])],
  last_activity: now() - ago, first_activity: now() - 86400 * (10 + id),
  access_point: link === 'wifi'
    ? { connectivity_type: 'wifi', wifi_information: { band, ssid: 'Maison', signal } }
    : { connectivity_type: 'ethernet' }
});

const state = { wifi: true, ports: new Map(), rebootAt: 0 };
export function demoFreeboxAction(p) {
  if (p.op === 'wifi') state.wifi = !!p.enabled;
  else if (p.op === 'port') state.ports.set(Number(p.id), !!p.enabled);
  else if (p.op === 'reboot') state.rebootAt = Date.now();
  else if (p.op !== 'wol') throw new Error('Action inconnue');
  return { ok: true };
}

export function demoFreebox() {
  const raw = demoRaw();
  raw['wifi/config/'].enabled = state.wifi;
  if (!state.wifi) for (const b of raw['wifi/bss/']) { b.status = { state: 'disabled', sta_count: 0 }; }
  for (const p of raw['fw/redir/']) if (state.ports.has(p.id)) p.enabled = state.ports.get(p.id);
  if (Date.now() - state.rebootAt < 60e3) { raw['system/'].uptime = 'moins d\'une minute'; raw['system/'].uptime_val = Math.round((Date.now() - state.rebootAt) / 1000); }
  return raw;
}

function demoRaw() {
  const t = now();
  return {
    'connection/': {
      state: 'up', media: 'ftth', type: 'ethernet', ipv4: '203.0.113.42', ipv6: '2001:db8:4f2a:1c80::1',
      rate_down: 48_200_000 + Math.round(Math.random() * 9e6), rate_up: 3_100_000 + Math.round(Math.random() * 1e6),
      bandwidth_down: 5_000_000_000, bandwidth_up: 700_000_000, bytes_down: 2_841_000_000_000, bytes_up: 412_000_000_000
    },
    'system/': {
      firmware_version: '4.9.6', mac: 'F4:CA:E5:00:10:20', serial: '00000000000000', uptime: '12 jours 4 heures 31 minutes', uptime_val: 1053060,
      board_name: 'fbxgw9r', model_info: { name: 'fbxgw9r', pretty_name: 'Freebox Pop' }, disk_status: 'not_detected',
      sensors: [{ id: 'temp_cpu0', name: 'Température CPU 0', value: 58 }, { id: 'temp_cpu1', name: 'Température CPU 1', value: 57 }, { id: 'temp_t1', name: 'Température Switch', value: 49 }],
      fans: [{ id: 'fan0_speed', name: 'Ventilateur 1', value: 1810 }]
    },
    'lan/browser/pub/': [
      host(1, 'nas', 'nas', 'Synology', '00:11:32:aa:01:10', '192.168.1.10', { link: 'ethernet', v6: '2001:db8:4f2a:1c80::10', ago: 5 }),
      host(2, 'serveur-media', 'workstation', 'Intel', 'a4:bb:6d:22:01:11', '192.168.1.11', { link: 'ethernet', ago: 8 }),
      host(3, 'Freebox Player Pop', 'freebox_player', 'Freebox SAS', '34:27:92:00:aa:21', '192.168.1.21', { link: 'ethernet', ago: 12 }),
      host(4, 'PC-Bureau', 'workstation', 'ASUSTek', '9c:6b:00:12:34:30', '192.168.1.30', { link: 'ethernet', v6: '2001:db8:4f2a:1c80::30', ago: 20 }),
      host(5, 'Portable-Alice', 'laptop', 'Intel', '3c:a9:f4:10:20:31', '192.168.1.31', { band: '5g', signal: -48, ago: 40 }),
      host(6, 'iPhone-Alice', 'smartphone', 'Apple', 'f2:18:98:ab:cd:32', '192.168.1.32', { band: '5g', signal: -61, ago: 15 }),
      host(7, 'Pixel-Bob', 'smartphone', 'Google', '5a:2c:91:ef:01:33', '192.168.1.33', { band: '6g', signal: -55, ago: 60 }),
      host(8, 'Tablette', 'tablet', 'Samsung', 'b4:ef:39:44:55:34', '192.168.1.34', { band: '2d4g', signal: -70, active: false, ago: 7200 }),
      host(9, 'Imprimante', 'printer', 'Brother', '00:80:77:12:ab:40', '192.168.1.40', { band: '2d4g', signal: -66, ago: 300 }),
      host(10, 'home-assistant', 'networking_device', 'Raspberry Pi', 'dc:a6:32:00:11:41', '192.168.1.41', { link: 'ethernet', ago: 3 }),
      host(11, 'Thermostat', 'ip_camera', 'Netatmo', '70:ee:50:aa:bb:42', '192.168.1.42', { band: '2d4g', signal: -63, ago: 90 }),
      host(12, 'TV-Salon', 'television', 'LG', '58:fd:b1:22:33:43', '192.168.1.43', { link: 'ethernet', active: false, ago: 36000 }),
      host(13, 'Console', 'vg_console', 'Sony', '0c:fe:45:99:88:44', '192.168.1.44', { band: '5g', signal: -58, active: false, ago: 172800 })
    ],
    'lan/config/': { ip: '192.168.1.254', name: 'Freebox Server', name_dns: 'freebox-server', name_mdns: 'Freebox-Server', name_netbios: 'Freebox_Server', mode: 'router' },
    'dhcp/config/': { enabled: true, gateway: '192.168.1.254', netmask: '255.255.255.0', ip_range_start: '192.168.1.100', ip_range_end: '192.168.1.200', always_broadcast: false, sticky_assign: true, dns: ['192.168.1.254', '1.1.1.1', '', '', ''] },
    'dhcp/static_lease/': [
      { id: '00:11:32:aa:01:10', mac: '00:11:32:aa:01:10', ip: '192.168.1.10', comment: 'Serveur principal', hostname: 'nas' },
      { id: 'a4:bb:6d:22:01:11', mac: 'a4:bb:6d:22:01:11', ip: '192.168.1.11', comment: '', hostname: 'serveur-media' },
      { id: '9c:6b:00:12:34:30', mac: '9c:6b:00:12:34:30', ip: '192.168.1.30', comment: 'Wake-on-LAN', hostname: 'PC-Bureau' },
      { id: 'dc:a6:32:00:11:41', mac: 'dc:a6:32:00:11:41', ip: '192.168.1.41', comment: 'Domotique', hostname: 'home-assistant' },
      { id: '00:80:77:12:ab:40', mac: '00:80:77:12:ab:40', ip: '192.168.1.40', comment: '', hostname: 'Imprimante' }
    ],
    'dhcp/dynamic_lease/': Array.from({ length: 6 }, (_, i) => ({ mac: `02:00:00:00:00:${10 + i}`, ip: `192.168.1.${120 + i}`, lease_remaining: 40000 })),
    'wifi/config/': { enabled: true, mac_filter_state: 'disabled' },
    'wifi/ap/': [
      { id: 0, name: '2.4G', config: { band: '2d4g' }, status: { state: 'active', primary_channel: 6, channel_width: '20' } },
      { id: 1, name: '5G', config: { band: '5g' }, status: { state: 'active', primary_channel: 36, channel_width: '160' } },
      { id: 2, name: '6G', config: { band: '6g' }, status: { state: 'active', primary_channel: 37, channel_width: '320' } }
    ],
    'wifi/bss/': [
      { id: 'F4:CA:E5:00:10:21', phy_id: 0, status: { state: 'active', sta_count: 2 }, config: { enabled: true, ssid: 'Maison', hide_ssid: false, encryption: 'wpa23_psk' } },
      { id: 'F4:CA:E5:00:10:22', phy_id: 1, status: { state: 'active', sta_count: 2 }, config: { enabled: true, ssid: 'Maison', hide_ssid: false, encryption: 'wpa23_psk' } },
      { id: 'F4:CA:E5:00:10:23', phy_id: 2, status: { state: 'active', sta_count: 1 }, config: { enabled: true, ssid: 'Maison', hide_ssid: false, encryption: 'wpa3_sae' } },
      { id: 'F4:CA:E5:00:10:24', phy_id: 1, status: { state: 'disabled', sta_count: 0 }, config: { enabled: false, ssid: 'Invités', hide_ssid: false, encryption: 'wpa2_psk_ccmp' } }
    ],
    'fw/redir/': [
      { id: 1, enabled: true, ip_proto: 'tcp', wan_port_start: 443, wan_port_end: 443, lan_ip: '192.168.1.10', lan_port: 443, comment: 'Reverse proxy HTTPS', hostname: 'nas', src_ip: '0.0.0.0' },
      { id: 2, enabled: true, ip_proto: 'tcp', wan_port_start: 80, wan_port_end: 80, lan_ip: '192.168.1.10', lan_port: 80, comment: 'Reverse proxy HTTP', hostname: 'nas', src_ip: '0.0.0.0' },
      { id: 3, enabled: true, ip_proto: 'udp', wan_port_start: 51820, wan_port_end: 51820, lan_ip: '192.168.1.10', lan_port: 51820, comment: 'WireGuard', hostname: 'nas', src_ip: '0.0.0.0' },
      { id: 4, enabled: false, ip_proto: 'tcp', wan_port_start: 32400, wan_port_end: 32400, lan_ip: '192.168.1.11', lan_port: 32400, comment: 'Plex', hostname: 'serveur-media', src_ip: '0.0.0.0' },
      { id: 5, enabled: true, ip_proto: 'tcp', wan_port_start: 6881, wan_port_end: 6889, lan_ip: '192.168.1.10', lan_port: 6881, comment: 'Torrents', hostname: 'nas', src_ip: '0.0.0.0' }
    ],
    'call/log/': [
      { id: 3, type: 'missed', datetime: t - 3600 * 2, number: '0102030405', name: '0102030405', duration: 0, new: true },
      { id: 2, type: 'accepted', datetime: t - 86400, number: '0611223344', name: 'Bob', duration: 412, new: false },
      { id: 1, type: 'outgoing', datetime: t - 86400 * 2, number: '0511223344', name: 'Plombier', duration: 95, new: false }
    ]
  };
}
