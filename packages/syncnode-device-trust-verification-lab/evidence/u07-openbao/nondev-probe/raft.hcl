storage "raft" {
  path = "./evidence/u07-openbao/nondev-probe/raft"
  node_id = "dt-lab-1"
}
listener "tcp" {
  address = "127.0.0.1:18201"
  tls_disable = true
}
disable_mlock = true
api_addr = "http://127.0.0.1:18201"
cluster_addr = "https://127.0.0.1:18211"
ui = false
