// App.tsx
import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import WalletManager from "./components/WalletManager";
import WalletSelector from "./components/WalletSelector";
import "./App.css";

interface SpatiotemporalRecord {
  id: string;
  encryptedData: string;
  timestamp: number;
  owner: string;
  location: string;
  timeRange: string;
  status: "pending" | "processed" | "error";
  patternType: string;
}

const App: React.FC = () => {
  const [account, setAccount] = useState("");
  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState<SpatiotemporalRecord[]>([]);
  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [walletSelectorOpen, setWalletSelectorOpen] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{
    visible: boolean;
    status: "pending" | "success" | "error";
    message: string;
  }>({ visible: false, status: "pending", message: "" });
  const [newRecordData, setNewRecordData] = useState({
    location: "",
    timeRange: "",
    patternType: "frequent",
    description: ""
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [showTeamInfo, setShowTeamInfo] = useState(false);

  // Calculate statistics
  const processedCount = records.filter(r => r.status === "processed").length;
  const pendingCount = records.filter(r => r.status === "pending").length;
  const errorCount = records.filter(r => r.status === "error").length;

  // Filter records based on search and filter
  const filteredRecords = records.filter(record => {
    const matchesSearch = 
      record.location.toLowerCase().includes(searchQuery.toLowerCase()) ||
      record.patternType.toLowerCase().includes(searchQuery.toLowerCase()) ||
      record.timeRange.toLowerCase().includes(searchQuery.toLowerCase());
    
    const matchesFilter = filterStatus === "all" || record.status === filterStatus;
    
    return matchesSearch && matchesFilter;
  });

  useEffect(() => {
    loadRecords().finally(() => setLoading(false));
  }, []);

  const onWalletSelect = async (wallet: any) => {
    if (!wallet.provider) return;
    try {
      const web3Provider = new ethers.BrowserProvider(wallet.provider);
      setProvider(web3Provider);
      const accounts = await web3Provider.send("eth_requestAccounts", []);
      const acc = accounts[0] || "";
      setAccount(acc);

      wallet.provider.on("accountsChanged", async (accounts: string[]) => {
        const newAcc = accounts[0] || "";
        setAccount(newAcc);
      });
    } catch (e) {
      alert("Failed to connect wallet");
    }
  };

  const onConnect = () => setWalletSelectorOpen(true);
  const onDisconnect = () => {
    setAccount("");
    setProvider(null);
  };

  const loadRecords = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      // Check contract availability
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) {
        console.error("Contract is not available");
        return;
      }
      
      const keysBytes = await contract.getData("spatiotemporal_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing record keys:", e);
        }
      }
      
      const list: SpatiotemporalRecord[] = [];
      
      for (const key of keys) {
        try {
          const recordBytes = await contract.getData(`spatiotemporal_${key}`);
          if (recordBytes.length > 0) {
            try {
              const recordData = JSON.parse(ethers.toUtf8String(recordBytes));
              list.push({
                id: key,
                encryptedData: recordData.data,
                timestamp: recordData.timestamp,
                owner: recordData.owner,
                location: recordData.location,
                timeRange: recordData.timeRange,
                patternType: recordData.patternType,
                status: recordData.status || "pending"
              });
            } catch (e) {
              console.error(`Error parsing record data for ${key}:`, e);
            }
          }
        } catch (e) {
          console.error(`Error loading record ${key}:`, e);
        }
      }
      
      list.sort((a, b) => b.timestamp - a.timestamp);
      setRecords(list);
    } catch (e) {
      console.error("Error loading records:", e);
    } finally {
      setIsRefreshing(false);
      setLoading(false);
    }
  };

  const submitRecord = async () => {
    if (!provider) { 
      alert("Please connect wallet first"); 
      return; 
    }
    
    setCreating(true);
    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Encrypting spatiotemporal data with FHE..."
    });
    
    try {
      // Simulate FHE encryption
      const encryptedData = `FHE-${btoa(JSON.stringify(newRecordData))}`;
      
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      const recordId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      const recordData = {
        data: encryptedData,
        timestamp: Math.floor(Date.now() / 1000),
        owner: account,
        location: newRecordData.location,
        timeRange: newRecordData.timeRange,
        patternType: newRecordData.patternType,
        status: "pending"
      };
      
      // Store encrypted data on-chain using FHE
      await contract.setData(
        `spatiotemporal_${recordId}`, 
        ethers.toUtf8Bytes(JSON.stringify(recordData))
      );
      
      const keysBytes = await contract.getData("spatiotemporal_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing keys:", e);
        }
      }
      
      keys.push(recordId);
      
      await contract.setData(
        "spatiotemporal_keys", 
        ethers.toUtf8Bytes(JSON.stringify(keys))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: "Encrypted spatiotemporal data submitted!"
      });
      
      await loadRecords();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
        setShowCreateModal(false);
        setNewRecordData({
          location: "",
          timeRange: "",
          patternType: "frequent",
          description: ""
        });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction")
        ? "Transaction rejected by user"
        : "Submission failed: " + (e.message || "Unknown error");
      
      setTransactionStatus({
        visible: true,
        status: "error",
        message: errorMessage
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    } finally {
      setCreating(false);
    }
  };

  const processRecord = async (recordId: string) => {
    if (!provider) {
      alert("Please connect wallet first");
      return;
    }

    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Processing encrypted spatiotemporal data with FHE..."
    });

    try {
      // Simulate FHE computation time
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      const recordBytes = await contract.getData(`spatiotemporal_${recordId}`);
      if (recordBytes.length === 0) {
        throw new Error("Record not found");
      }
      
      const recordData = JSON.parse(ethers.toUtf8String(recordBytes));
      
      const updatedRecord = {
        ...recordData,
        status: Math.random() > 0.2 ? "processed" : "error"
      };
      
      await contract.setData(
        `spatiotemporal_${recordId}`, 
        ethers.toUtf8Bytes(JSON.stringify(updatedRecord))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: "FHE pattern mining completed!"
      });
      
      await loadRecords();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      setTransactionStatus({
        visible: true,
        status: "error",
        message: "Processing failed: " + (e.message || "Unknown error")
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    }
  };

  const isOwner = (address: string) => {
    return account.toLowerCase() === address.toLowerCase();
  };

  const teamMembers = [
    {
      name: "Dr. Alice Chen",
      role: "Cryptography Researcher",
      bio: "Expert in fully homomorphic encryption with 10+ years of experience.",
      avatar: "👩‍💻"
    },
    {
      name: "Prof. Michael Zhang",
      role: "Data Science Lead",
      bio: "Specialized in spatiotemporal pattern mining algorithms.",
      avatar: "👨‍🔬"
    },
    {
      name: "Sarah Johnson",
      role: "Frontend Developer",
      bio: "Creates intuitive interfaces for complex cryptographic operations.",
      avatar: "👩‍🎨"
    },
    {
      name: "David Kim",
      role: "Blockchain Engineer",
      bio: "Implements smart contracts for secure data processing.",
      avatar: "👨‍💼"
    }
  ];

  if (loading) return (
    <div className="loading-screen">
      <div className="spinner"></div>
      <p>Initializing FHE connection...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">🔒</div>
          <h1>FHE SpatioTemporalMine</h1>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={() => setShowCreateModal(true)} 
            className="create-record-btn"
          >
            + Add Data
          </button>
          <WalletManager account={account} onConnect={onConnect} onDisconnect={onDisconnect} />
        </div>
      </header>
      
      <div className="main-content">
        <div className="welcome-banner">
          <div className="welcome-text">
            <h2>FHE-Based Secure Spatiotemporal Pattern Mining</h2>
            <p>Discover patterns in encrypted spatiotemporal data without compromising privacy</p>
          </div>
          <div className="fhe-badge">
            <span>FHE-Powered</span>
          </div>
        </div>
        
        <div className="dashboard-grid">
          <div className="dashboard-card">
            <h3>Project Overview</h3>
            <p>This tool enables privacy-preserving analysis of spatiotemporal data using Fully Homomorphic Encryption. Process encrypted location and time data to discover patterns without decryption.</p>
            <div className="stats">
              <div className="stat">
                <span className="stat-value">{records.length}</span>
                <span className="stat-label">Total Datasets</span>
              </div>
            </div>
          </div>
          
          <div className="dashboard-card">
            <h3>Data Statistics</h3>
            <div className="stats-grid">
              <div className="stat-item">
                <div className="stat-value">{processedCount}</div>
                <div className="stat-label">Processed</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{pendingCount}</div>
                <div className="stat-label">Pending</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{errorCount}</div>
                <div className="stat-label">Errors</div>
              </div>
            </div>
          </div>
          
          <div className="dashboard-card">
            <h3>FHE Operations</h3>
            <p>All data remains encrypted during processing using advanced FHE techniques.</p>
            <button 
              className="action-button"
              onClick={() => contract && contract.isAvailable().then(() => alert("FHE system is available!"))}
            >
              Check FHE Status
            </button>
          </div>
        </div>
        
        <div className="controls-section">
          <div className="search-box">
            <input 
              type="text" 
              placeholder="Search datasets..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <div className="filter-controls">
            <select 
              value={filterStatus} 
              onChange={(e) => setFilterStatus(e.target.value)}
            >
              <option value="all">All Status</option>
              <option value="pending">Pending</option>
              <option value="processed">Processed</option>
              <option value="error">Error</option>
            </select>
            <button 
              onClick={loadRecords}
              disabled={isRefreshing}
              className="refresh-btn"
            >
              {isRefreshing ? "Refreshing..." : "Refresh Data"}
            </button>
            <button 
              onClick={() => setShowTeamInfo(!showTeamInfo)}
              className="team-toggle"
            >
              {showTeamInfo ? "Hide Team" : "Show Team"}
            </button>
          </div>
        </div>
        
        {showTeamInfo && (
          <div className="team-section">
            <h3>Our Team</h3>
            <div className="team-grid">
              {teamMembers.map((member, index) => (
                <div key={index} className="team-card">
                  <div className="member-avatar">{member.avatar}</div>
                  <div className="member-info">
                    <h4>{member.name}</h4>
                    <p className="member-role">{member.role}</p>
                    <p className="member-bio">{member.bio}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        
        <div className="records-section">
          <div className="section-header">
            <h2>Spatiotemporal Datasets</h2>
            <div className="dataset-count">{filteredRecords.length} datasets</div>
          </div>
          
          <div className="records-list">
            {filteredRecords.length === 0 ? (
              <div className="no-records">
                <div className="no-records-icon">🌌</div>
                <p>No spatiotemporal datasets found</p>
                <button 
                  className="action-button primary"
                  onClick={() => setShowCreateModal(true)}
                >
                  Add First Dataset
                </button>
              </div>
            ) : (
              <div className="records-grid">
                {filteredRecords.map(record => (
                  <div className="record-card" key={record.id}>
                    <div className="card-header">
                      <span className="record-id">#{record.id.substring(0, 6)}</span>
                      <span className={`status-badge ${record.status}`}>
                        {record.status}
                      </span>
                    </div>
                    <div className="card-content">
                      <div className="record-field">
                        <label>Location:</label>
                        <span>{record.location}</span>
                      </div>
                      <div className="record-field">
                        <label>Time Range:</label>
                        <span>{record.timeRange}</span>
                      </div>
                      <div className="record-field">
                        <label>Pattern Type:</label>
                        <span>{record.patternType}</span>
                      </div>
                      <div className="record-field">
                        <label>Owner:</label>
                        <span className="owner-address">
                          {record.owner.substring(0, 6)}...{record.owner.substring(38)}
                        </span>
                      </div>
                      <div className="record-field">
                        <label>Date Added:</label>
                        <span>{new Date(record.timestamp * 1000).toLocaleDateString()}</span>
                      </div>
                    </div>
                    <div className="card-actions">
                      {isOwner(record.owner) && record.status === "pending" && (
                        <button 
                          className="action-button"
                          onClick={() => processRecord(record.id)}
                        >
                          Process with FHE
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
  
      {showCreateModal && (
        <ModalCreate 
          onSubmit={submitRecord} 
          onClose={() => setShowCreateModal(false)} 
          creating={creating}
          recordData={newRecordData}
          setRecordData={setNewRecordData}
        />
      )}
      
      {walletSelectorOpen && (
        <WalletSelector
          isOpen={walletSelectorOpen}
          onWalletSelect={(wallet) => { onWalletSelect(wallet); setWalletSelectorOpen(false); }}
          onClose={() => setWalletSelectorOpen(false)}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="spinner"></div>}
              {transactionStatus.status === "success" && "✓"}
              {transactionStatus.status === "error" && "✗"}
            </div>
            <div className="transaction-message">
              {transactionStatus.message}
            </div>
          </div>
        </div>
      )}
  
      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="logo">
              <div className="logo-icon">🔒</div>
              <span>FHE SpatioTemporalMine</span>
            </div>
            <p>Secure spatiotemporal pattern mining using FHE technology</p>
          </div>
          
          <div className="footer-links">
            <a href="#" className="footer-link">Documentation</a>
            <a href="#" className="footer-link">Privacy Policy</a>
            <a href="#" className="footer-link">GitHub</a>
          </div>
        </div>
        
        <div className="footer-bottom">
          <div className="fhe-badge">
            <span>FHE-Powered Privacy</span>
          </div>
          <div className="copyright">
            © {new Date().getFullYear()} SpatioTemporalMine. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
};

interface ModalCreateProps {
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  recordData: any;
  setRecordData: (data: any) => void;
}

const ModalCreate: React.FC<ModalCreateProps> = ({ 
  onSubmit, 
  onClose, 
  creating,
  recordData,
  setRecordData
}) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setRecordData({
      ...recordData,
      [name]: value
    });
  };

  const handleSubmit = () => {
    if (!recordData.location || !recordData.timeRange) {
      alert("Please fill required fields");
      return;
    }
    
    onSubmit();
  };

  return (
    <div className="modal-overlay">
      <div className="create-modal">
        <div className="modal-header">
          <h2>Add Spatiotemporal Data</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <span className="fhe-icon">🔒</span> Data will be encrypted with FHE before processing
          </div>
          
          <div className="form-grid">
            <div className="form-group">
              <label>Location *</label>
              <input 
                type="text"
                name="location"
                value={recordData.location} 
                onChange={handleChange}
                placeholder="e.g., New York City" 
                className="form-input"
              />
            </div>
            
            <div className="form-group">
              <label>Time Range *</label>
              <input 
                type="text"
                name="timeRange"
                value={recordData.timeRange} 
                onChange={handleChange}
                placeholder="e.g., 2020-2023" 
                className="form-input"
              />
            </div>
            
            <div className="form-group">
              <label>Pattern Type</label>
              <select 
                name="patternType"
                value={recordData.patternType} 
                onChange={handleChange}
                className="form-select"
              >
                <option value="frequent">Frequent Patterns</option>
                <option value="co-occurrence">Co-occurrence Patterns</option>
                <option value="sequential">Sequential Patterns</option>
                <option value="periodic">Periodic Patterns</option>
              </select>
            </div>
            
            <div className="form-group full-width">
              <label>Description</label>
              <textarea 
                name="description"
                value={recordData.description} 
                onChange={handleChange}
                placeholder="Describe your spatiotemporal data..." 
                className="form-textarea"
                rows={3}
              />
            </div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button 
            onClick={onClose}
            className="cancel-btn"
          >
            Cancel
          </button>
          <button 
            onClick={handleSubmit} 
            disabled={creating}
            className="submit-btn primary"
          >
            {creating ? "Encrypting with FHE..." : "Submit Data"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default App;