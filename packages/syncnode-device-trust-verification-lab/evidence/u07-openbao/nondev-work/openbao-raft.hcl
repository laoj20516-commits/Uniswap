
storage "raft" {
  path    = "D:/my-uniswap-interface-main/packages/syncnode-device-trust-verification-lab/evidence/u07-openbao/nondev-work/raft-storage"
  node_id = "dt-lab-nondev-1"
}

listener "tcp" {
  address     = "127.0.0.1:50618"
  tls_disable = true
}

api_addr     = "http://127.0.0.1:50618"
cluster_addr = "https://127.0.0.1:50620"
ui           = false
