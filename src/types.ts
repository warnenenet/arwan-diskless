export type DriverClass = 'Net' | 'Display' | 'System' | 'Hid';
export type DriverStage = 'WinPE' | 'Windows' | 'Both';
export type DriverApprovalStatus = 'pending_approval' | 'approved' | 'rejected';
export type LunMode = 'shared_writeback' | 'persistent' | 'read_only';
export type DhcpMode = 'proxy' | 'dedicated';
export type ClientStatus = 'online' | 'booting' | 'offline' | 'super_user_pending';
export type CacheMode = 'ram_only' | 'ssd_only' | 'tiered';
export type MountMode = 'read_only' | 'read_write' | 'differencing_rw';
export type RestorePointState = 'base' | 'available' | 'current';
export type DiskRole = 'image_disk' | 'game_disk' | 'writeback_disk' | 'gamesave_disk' | 'ssd_cache' | 'backup_disk' | 'local_disk';

export interface LunMapping {
  lun: number;
  physical_disk: string;
  drive_letter: string;
  label: string;
  mode: LunMode;
}

export interface ServerConfig {
  server: {
    name: string;
    listen_ip: string;
    admin_api_port: number;
  };
  dhcp: {
    mode: DhcpMode;
    port: number;
    subnet_mask: string;
    router: string;
    pool_start: string;
    pool_end: string;
  };
  iscsi: {
    port: number;
    queue_depth: number;
    target_iqn_prefix: string;
  };
  cache: {
    image_cache_mb: number;
    game_cache_mb: number;
    writeback_ram_mb_per_client: number;
    writeback_ssd_path: string;
  };
  writeback: {
    reset_on_reboot: boolean;
    super_user_persist: boolean;
  };
  boot: {
    ipxe_file: string;
    tftp_port: number;
    tftp_root: string;
    tftp_block_size: number;
    tftp_window_size: number;
    ipv4_only: boolean;
  };
  driver: {
    driver_db_path: string;
    winpe_inject: boolean;
    hvci_filter: boolean;
  };
  image: {
    golden_path: string;
    max_versions: number;
    snapshot_before_update: boolean;
  };
  load_balancer: {
    enabled: boolean;
    vip: string;
    backend_servers: string[];
  };
}

export interface HardwareInfo {
  cpu: string;
  gpu: string;
  nic_name: string;
  nic_vendor_id: string;
  nic_device_id: string;
  motherboard: string;
  ram_gb: number;
  uefi_secure_boot: boolean;
  tpm_2_0: boolean;
  hvci_enabled: boolean;
  vbs_enabled?: boolean;
  iommu_enabled?: boolean;
  boot_type?: 'UEFI' | 'BIOS';
  non_hvci_drivers?: string[];
  game_install_drive?: string;
}

export interface ClientRecord {
  id: string;
  hostname: string;
  mac: string;
  ip: string;
  status: ClientStatus;
  super_user: boolean;
  golden_version: string;
  last_boot_seconds: number;
  server_node: string;
  writeback_ram_mb: number;
  writeback_ssd_mb: number;
  gamesave_path: string;
  gamesave_size_mb: number;
  tpm_maintenance_ok: boolean;
  matched_nic_driver: string | null;
  hardware: HardwareInfo;
  last_seen: string;
}

export interface GoldenImageVersion {
  version: string;
  filename: string;
  size_gb: number;
  active: boolean;
  snapshot_taken: boolean;
  notes: string;
  created_at: string;
  committed_from?: string;
}

export interface DriverPackage {
  id: string;
  vendor_id: string;
  device_id: string;
  name: string;
  class: DriverClass;
  applicable_stage: DriverStage;
  hvci_compatible: boolean;
  version: string;
  inf_path: string;
  sys_path: string;
  cat_path: string;
  whql_signed?: boolean;
  winpe_ready?: boolean;
  source?: string;
  approval_status?: DriverApprovalStatus;
}

export interface CacheStats {
  image_cache_mb: number;
  image_used_mb: number;
  game_cache_mb: number;
  game_used_mb: number;
  hit_rate_percent: number;
  read_hits: number;
  read_misses: number;
  throughput_mbps: number;
}

export interface WritebackClientStat {
  client_id: string;
  hostname: string;
  ram_used_mb: number;
  ssd_flushed_mb: number;
  super_user: boolean;
  dirty_blocks: number;
}

export interface LunMappingPayload {
  gamedisk: LunMapping[];
  gamesave: LunMapping;
}

export interface BrandingInfo {
  product_name: string;
  company_name: string;
  copyright: string;
  iqn_prefix: string;
  setup_filename: string;
  workspace_zip: string;
}

export interface PhysicalDiskInfo {
  index: number;
  device_path: string;
  model: string;
  size_gb: number;
  bus_type: string;
  has_os_partition: boolean;
  assigned_label: string | null;
}

export interface RedirectConfig {
  enabled: boolean;
  shared_root: string;
  persist_root: string;
  saveslots_root: string;
  shared_paths: string[];
  per_client_paths: string[];
  ignore_paths: string[];
  registry_keys: string[];
  auto_detect_markers: string[];
  imagemaker_exclude: string[];
}

export interface PersistUsageItem {
  client_id: string;
  hostname: string;
  mac: string;
  persist_path: string;
  used_mb: number;
  quota_mb: number;
  junction_count: number;
}

export interface RestorePoint {
  id: string;
  parent_id: string | null;
  filename: string;
  size_gb: number;
  created_at: string;
  state: RestorePointState;
  comment: string;
}

export interface MountedImageSession {
  restore_point_id: string;
  vhdx_path: string;
  drive_letter: string;
  mode: MountMode;
  mounted_at: string;
  diff_vhdx_path: string | null;
}

export interface SsdCacheConfig {
  enabled: boolean;
  mode: CacheMode;
  physical_disk: string;
  size_gb: number;
  cluster_size_kb: 32 | 64;
  max_ram_percent: number;
  low_memory_threshold_percent: number;
  server_physical_ram_gb: number;
}

export interface ServerDiskEntry {
  id: string;
  physical_disk: string;
  drive_letter: string;
  client_drive_letter: string;
  model: string;
  capacity_gb: number;
  free_gb: number;
  role: DiskRole;
}

export interface NetworkPerformanceConfig {
  jumbo_frames: boolean;
  mtu: number;
  per_client_rate_limit_mbps: number;
  iscsi_mpio: boolean;
  qos_priority: 'iscsi' | 'balanced';
}

export interface ServerStateSnapshot {
  branding: BrandingInfo;
  config: ServerConfig;
  clients: ClientRecord[];
  images: GoldenImageVersion[];
  restore_points: RestorePoint[];
  mounted_image: MountedImageSession | null;
  drivers: DriverPackage[];
  gamedisk: LunMapping[];
  gamesave: LunMapping;
  physical_disks: PhysicalDiskInfo[];
  server_disks: ServerDiskEntry[];
  ssd_cache: SsdCacheConfig;
  network_performance: NetworkPerformanceConfig;
  redirect_config: RedirectConfig;
  cache_stats: CacheStats;
  target_total_clients: number;
}

export interface RustWorkspaceFile {
  path: string;
  size: number;
  category: 'manifest' | 'crate' | 'installer' | 'script' | 'signing' | 'config' | 'docs';
}
