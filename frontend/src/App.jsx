import React, { useState, useEffect } from 'react';
import { ethers } from 'ethers';
import { 
  Activity, 
  Layers, 
  Search, 
  PlusCircle, 
  Navigation, 
  CheckCircle, 
  AlertTriangle, 
  RefreshCw, 
  Database, 
  Cpu, 
  ShieldCheck,
  Calendar,
  Thermometer,
  User,
  ExternalLink
} from 'lucide-react';

// Import smart contract artifacts directly from hardhat outputs
// Note: In development, these files will be available after compile/deploy
import contractDeployInfo from '../../deployed_contract.json';
import coldChainArtifact from '../../blockchain/artifacts/contracts/ColdChain.sol/ColdChain.json';

const API_BASE_URL = 'http://localhost:8000/api';

function App() {
  // Navigation
  const [activeTab, setActiveTab] = useState('dashboard');
  
  // Web3 state
  const [provider, setProvider] = useState(null);
  const [signer, setSigner] = useState(null);
  const [currentAccount, setCurrentAccount] = useState('');
  const [contractAddress, setContractAddress] = useState('');
  const [ethersContract, setEthersContract] = useState(null);
  const [web3Error, setWeb3Error] = useState('');

  // App data state
  const [batches, setBatches] = useState([]);
  const [selectedBatchId, setSelectedBatchId] = useState(null);
  const [selectedBatchDetail, setSelectedBatchDetail] = useState(null);
  const [loading, setLoading] = useState(false);
  const [searchId, setSearchId] = useState('');
  const [verificationResult, setVerificationResult] = useState(null);

  // Forms state
  const [newBatchName, setNewBatchName] = useState('');
  const [newBatchManufacturer, setNewBatchManufacturer] = useState('');
  const [carrierAddress, setCarrierAddress] = useState('');
  const [recipientAddress, setRecipientAddress] = useState('');
  const [simTemp, setSimTemp] = useState('4.0');
  const [simHum, setSimHum] = useState('60');

  // Load deployed contract address
  useEffect(() => {
    if (contractDeployInfo && contractDeployInfo.address) {
      setContractAddress(contractDeployInfo.address);
    }
  }, []);

  // Initialize Web3 / MetaMask Connection
  const connectWallet = async () => {
    setWeb3Error('');
    if (window.ethereum) {
      try {
        const browserProvider = new ethers.BrowserProvider(window.ethereum);
        const accounts = await browserProvider.send('eth_requestAccounts', []);
        const browserSigner = await browserProvider.getSigner();
        
        setProvider(browserProvider);
        setSigner(browserSigner);
        setCurrentAccount(accounts[0]);

        if (contractAddress) {
          const contract = new ethers.Contract(
            contractAddress,
            coldChainArtifact.abi,
            browserSigner
          );
          setEthersContract(contract);
        }
      } catch (err) {
        console.error("User denied account access or error occurred:", err);
        setWeb3Error('Không thể kết nối ví: ' + err.message);
      }
    } else {
      setWeb3Error('MetaMask chưa được cài đặt. Vui lòng cài đặt extension MetaMask!');
    }
  };

  // Re-connect on account change
  useEffect(() => {
    if (window.ethereum) {
      window.ethereum.on('accountsChanged', (accounts) => {
        if (accounts.length > 0) {
          setCurrentAccount(accounts[0]);
          connectWallet();
        } else {
          setCurrentAccount('');
          setSigner(null);
          setEthersContract(null);
        }
      });
    }
  }, [contractAddress]);

  // Fetch batches from Python backend
  const fetchBatches = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/batches`);
      if (response.ok) {
        const data = await response.json();
        setBatches(data);
      }
    } catch (error) {
      console.error("Error fetching batches:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBatches();
    const interval = setInterval(fetchBatches, 10000); // Poll every 10s
    return () => clearInterval(interval);
  }, []);

  // Fetch single batch detail
  const fetchBatchDetail = async (id) => {
    setLoading(true);
    setVerificationResult(null);
    try {
      const response = await fetch(`${API_BASE_URL}/batches/${id}`);
      if (response.ok) {
        const data = await response.json();
        setSelectedBatchDetail(data);
        setSelectedBatchId(id);
        
        // Auto verify integrity if delivered
        if (data.metadata.sensor_hash) {
          verifyIntegrity(id);
        }
      } else {
        alert("Không tìm thấy lô hàng này.");
      }
    } catch (error) {
      console.error("Error fetching batch details:", error);
    } finally {
      setLoading(false);
    }
  };

  // Verify off-chain hash against on-chain hash
  const verifyIntegrity = async (id) => {
    try {
      const response = await fetch(`${API_BASE_URL}/batches/${id}/verify`);
      if (response.ok) {
        const data = await response.json();
        setVerificationResult(data);
      }
    } catch (error) {
      console.error("Error verifying data:", error);
    }
  };

  // Submit: Create Batch (On-Chain)
  const handleCreateBatch = async (e) => {
    e.preventDefault();
    if (!ethersContract) {
      alert("Vui lòng kết nối ví MetaMask trước!");
      return;
    }
    if (!newBatchName || !newBatchManufacturer) {
      alert("Vui lòng nhập đầy đủ thông tin!");
      return;
    }

    setLoading(true);
    try {
      console.log("Creating batch on-chain...");
      const tx = await ethersContract.createBatch(newBatchName, newBatchManufacturer);
      console.log("Transaction sent:", tx.hash);
      await tx.wait();
      
      alert("Tạo lô hàng thành công trên Blockchain!");
      setNewBatchName('');
      setNewBatchManufacturer('');
      
      // Sync backend
      await fetch(`${API_BASE_URL}/batches/sync`, { method: 'POST' });
      fetchBatches();
    } catch (error) {
      console.error("Error creating batch:", error);
      alert("Lỗi khi tạo lô hàng: " + error.message);
    } finally {
      setLoading(false);
    }
  };

  // Submit: Start Shipping (On-Chain)
  const handleStartShipping = async (batchId) => {
    if (!ethersContract) {
      alert("Vui lòng kết nối ví MetaMask trước!");
      return;
    }
    if (!carrierAddress || !recipientAddress) {
      alert("Vui lòng nhập địa chỉ ví của Carrier và Recipient!");
      return;
    }

    setLoading(true);
    try {
      console.log(`Starting shipping for batch ${batchId}...`);
      const tx = await ethersContract.startShipping(batchId, carrierAddress, recipientAddress);
      await tx.wait();
      
      alert("Đã bắt đầu vận chuyển và cấp quyền trên Blockchain!");
      setCarrierAddress('');
      setRecipientAddress('');
      
      // Sync backend
      await fetch(`${API_BASE_URL}/batches/sync`, { method: 'POST' });
      fetchBatchDetail(batchId);
    } catch (error) {
      console.error("Error starting shipping:", error);
      alert("Lỗi khi bắt đầu vận chuyển: " + error.message);
    } finally {
      setLoading(false);
    }
  };

  // Submit: Deliver Batch (On-Chain)
  const handleDeliverBatch = async (batchId) => {
    if (!ethersContract) {
      alert("Vui lòng kết nối ví MetaMask trước!");
      return;
    }

    setLoading(true);
    try {
      // 1. Get computed hash from backend
      const detailRes = await fetch(`${API_BASE_URL}/batches/${batchId}`);
      if (!detailRes.ok) throw new Error("Không thể kết nối Backend để lấy mã hash.");
      const detailData = await detailRes.json();
      const computedHash = detailData.computed_hash;

      if (!computedHash) {
        alert("Lưu ý: Chưa có dữ liệu cảm biến nào được ghi nhận cho lô hàng này. Một mã hash trống sẽ được ghi nhận.");
      }

      console.log(`Delivering batch ${batchId} with sensor logs hash: ${computedHash}...`);
      const tx = await ethersContract.deliverBatch(batchId, computedHash || "empty-logs-hash");
      await tx.wait();
      
      alert("Đã xác nhận giao nhận hàng và ghi mã hash dữ liệu lên Blockchain!");
      
      // Sync backend
      await fetch(`${API_BASE_URL}/batches/sync`, { method: 'POST' });
      fetchBatchDetail(batchId);
    } catch (error) {
      console.error("Error delivering batch:", error);
      alert("Lỗi khi hoàn thành giao nhận: " + error.message);
    } finally {
      setLoading(false);
    }
  };

  // Submit: Send Simulated Sensor Log (REST API to Backend)
  const handleSimulateLog = async (e) => {
    e.preventDefault();
    if (!selectedBatchId) return;

    try {
      const response = await fetch(`${API_BASE_URL}/simulate-log`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          batchId: parseInt(selectedBatchId),
          deviceId: 'ESP32_SIMULATOR',
          temperature: parseFloat(simTemp),
          humidity: parseFloat(simHum)
        })
      });
      if (response.ok) {
        // Refresh details
        fetchBatchDetail(selectedBatchId);
      }
    } catch (error) {
      console.error("Error simulating log:", error);
    }
  };

  // Helper formatting dates
  const formatDate = (timestamp) => {
    if (!timestamp || timestamp === 0) return 'N/A';
    return new Date(timestamp * 1000).toLocaleString('vi-VN');
  };

  const getStatusText = (status) => {
    switch (status) {
      case 'CREATED': return 'Đã tạo';
      case 'SHIPPING': return 'Đang vận chuyển';
      case 'DELIVERED': return 'Đã giao hàng';
      case 'COMPROMISED': return 'Vi phạm chuỗi lạnh';
      default: return status;
    }
  };

  const getStatusClass = (status) => {
    switch (status) {
      case 'CREATED': return 'badge-created';
      case 'SHIPPING': return 'badge-shipping';
      case 'DELIVERED': return 'badge-delivered';
      case 'COMPROMISED': return 'badge-compromised';
      default: return '';
    }
  };

  // Custom SVG Chart Builder
  const renderSVGChart = (logs) => {
    if (!logs || logs.length === 0) {
      return (
        <div className="flex-center" style={{height: '250px', color: 'var(--text-secondary)'}}>
          <Activity size={24} className="animate-pulse" style={{marginRight: '8px'}} />
          Chưa có dữ liệu cảm biến được ghi nhận.
        </div>
      );
    }

    const width = 600;
    const height = 250;
    const padding = 40;

    // Scale calculations
    const minTemp = 0; // Fixed floor for clear threshold display
    const maxTemp = 10; // Fixed ceiling
    
    const getX = (index) => {
      if (logs.length === 1) return padding + (width - 2 * padding) / 2;
      return padding + (index / (logs.length - 1)) * (width - 2 * padding);
    };

    const getY = (val) => {
      // Clamp values
      const clampedVal = Math.min(Math.max(val, minTemp), maxTemp);
      return height - padding - ((clampedVal - minTemp) / (maxTemp - minTemp)) * (height - 2 * padding);
    };

    // Build the SVG path points
    let pointsPath = "";
    logs.forEach((log, index) => {
      const x = getX(index);
      const y = getY(log.temperature);
      if (index === 0) {
        pointsPath += `M ${x} ${y}`;
      } else {
        pointsPath += ` L ${x} ${y}`;
      }
    });

    // Limit lines (2 degrees and 6 degrees)
    const yLimitMin = getY(2.0);
    const yLimitMax = getY(6.0);

    return (
      <div className="chart-container">
        <svg className="chart-svg" viewBox={`0 0 ${width} ${height}`}>
          <defs>
            <linearGradient id="chart-gradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.4"/>
              <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0.0"/>
            </linearGradient>
          </defs>

          {/* Grid lines */}
          {[0, 2, 4, 6, 8, 10].map((t) => (
            <g key={t}>
              <line 
                x1={padding} 
                y1={getY(t)} 
                x2={width - padding} 
                y2={getY(t)} 
                className="chart-grid-line"
              />
              <text x={padding - 10} y={getY(t) + 4} textAnchor="end" className="chart-text">
                {t}°C
              </text>
            </g>
          ))}

          {/* X Axis label (First and last timestamps) */}
          <text x={padding} y={height - 10} textAnchor="start" className="chart-text">
            {new Date(logs[0].timestamp * 1000).toLocaleTimeString('vi-VN')}
          </text>
          {logs.length > 1 && (
            <text x={width - padding} y={height - 10} textAnchor="end" className="chart-text">
              {new Date(logs[logs.length - 1].timestamp * 1000).toLocaleTimeString('vi-VN')}
            </text>
          )}

          {/* Limits area */}
          <line x1={padding} y1={yLimitMin} x2={width - padding} y2={yLimitMin} className="chart-limit-line" />
          <line x1={padding} y1={yLimitMax} x2={width - padding} y2={yLimitMax} className="chart-limit-line" />
          <text x={width - padding - 10} y={yLimitMin - 5} className="chart-limit-label" textAnchor="end">Min: 2.0°C</text>
          <text x={width - padding - 10} y={yLimitMax + 12} className="chart-limit-label" textAnchor="end">Max: 6.0°C</text>

          {/* Data area (gradient) */}
          {logs.length > 1 && (
            <path 
              d={`${pointsPath} L ${getX(logs.length - 1)} ${height - padding} L ${getX(0)} ${height - padding} Z`} 
              className="chart-area"
            />
          )}

          {/* Data line */}
          <path d={pointsPath} className="chart-line" />

          {/* Data points */}
          {logs.map((log, index) => {
            const isAnomaly = log.temperature < 2.0 || log.temperature > 6.0;
            return (
              <circle
                key={index}
                cx={getX(index)}
                cy={getY(log.temperature)}
                r="4"
                className="chart-dot"
                style={{
                  stroke: isAnomaly ? 'var(--danger)' : 'var(--accent-primary)',
                  fill: isAnomaly ? 'rgba(239, 68, 68, 0.2)' : 'var(--bg-primary)'
                }}
              >
                <title>
                  {`Temp: ${log.temperature}°C\nHum: ${log.humidity}%\nTime: ${new Date(log.timestamp * 1000).toLocaleTimeString()}`}
                </title>
              </circle>
            );
          })}
        </svg>
      </div>
    );
  };

  return (
    <div className="app-container">
      {/* Header */}
      <header className="app-header">
        <div className="logo-container">
          <div className="flex-center" style={{
            background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))',
            borderRadius: '10px',
            padding: '0.4rem'
          }}>
            <Cpu size={24} color="#fff" />
          </div>
          <div>
            <h1 className="logo-text">ColdChain Ledger</h1>
            <p className="logo-subtitle">IoT & Blockchain Traceability</p>
          </div>
        </div>
        
        <div style={{display: 'flex', alignItems: 'center', gap: '1rem'}}>
          {contractAddress && (
            <span style={{fontSize: '0.75rem', color: 'var(--text-secondary)'}} className="flex-center gap-sm">
              <Database size={14} />
              Contract: <code>{contractAddress.substring(0, 6)}...{contractAddress.substring(38)}</code>
            </span>
          )}
          
          <button 
            className={`wallet-btn ${currentAccount ? 'connected' : ''}`}
            onClick={connectWallet}
          >
            {currentAccount 
              ? `${currentAccount.substring(0, 6)}...${currentAccount.substring(38)}` 
              : 'Kết nối MetaMask'
            }
          </button>
        </div>
      </header>

      {web3Error && (
        <div className="indicator-card" style={{margin: '1rem 2rem 0 2rem'}}>
          <AlertTriangle color="var(--danger)" />
          <span style={{fontSize: '0.9rem'}}>{web3Error}</span>
        </div>
      )}

      {/* Tabs Control */}
      <div style={{display: 'flex', gap: '1rem', padding: '1.5rem 2rem 0 2rem', borderBottom: '1px solid rgba(255,255,255,0.05)'}}>
        <button 
          className="btn-outline" 
          style={{
            borderBottom: activeTab === 'dashboard' ? '2px solid var(--accent-primary)' : 'none',
            borderRadius: '6px 6px 0 0',
            backgroundColor: activeTab === 'dashboard' ? 'rgba(255,255,255,0.02)' : 'transparent'
          }}
          onClick={() => setActiveTab('dashboard')}
        >
          <span className="flex-center gap-sm"><Layers size={16} /> Bảng điều khiển</span>
        </button>
        <button 
          className="btn-outline"
          style={{
            borderBottom: activeTab === 'traceability' ? '2px solid var(--accent-primary)' : 'none',
            borderRadius: '6px 6px 0 0',
            backgroundColor: activeTab === 'traceability' ? 'rgba(255,255,255,0.02)' : 'transparent'
          }}
          onClick={() => {
            setActiveTab('traceability');
            if (selectedBatchId) fetchBatchDetail(selectedBatchId);
          }}
        >
          <span className="flex-center gap-sm"><Search size={16} /> Truy xuất nguồn gốc</span>
        </button>
      </div>

      {/* Main Content */}
      <main className="dashboard-grid">
        {activeTab === 'dashboard' ? (
          <>
            {/* Left: Batches List */}
            <section className="glass-card">
              <div className="flex-between" style={{marginBottom: '1rem', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '0.75rem'}}>
                <h2 className="card-title" style={{border: 'none', margin: 0, padding: 0}}>
                  <Layers size={20} color="var(--accent-primary)" /> Danh sách lô Vaccine
                </h2>
                <button className="btn-outline" onClick={fetchBatches} disabled={loading}>
                  <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
                </button>
              </div>

              <div className="table-container">
                {batches.length === 0 ? (
                  <p className="text-center" style={{padding: '2rem', color: 'var(--text-secondary)'}}>Chưa có lô hàng nào được khởi tạo.</p>
                ) : (
                  <table className="custom-table">
                    <thead>
                      <tr>
                        <th>Mã lô</th>
                        <th>Tên Vaccine</th>
                        <th>Nhà sản xuất</th>
                        <th>Trạng thái</th>
                        <th>Số vi phạm</th>
                        <th>Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {batches.map((b) => (
                        <tr key={b.batch_id}>
                          <td><strong>#{b.batch_id}</strong></td>
                          <td>{b.name}</td>
                          <td>{b.manufacturer}</td>
                          <td>
                            <span className={`badge ${getStatusClass(b.status)}`}>
                              {getStatusText(b.status)}
                            </span>
                          </td>
                          <td style={{textAlign: 'center'}}>
                            <span className={b.excursion_count > 0 ? "text-danger font-bold" : "text-success"}>
                              {b.excursion_count}
                            </span>
                          </td>
                          <td>
                            <button 
                              className="btn-outline" 
                              style={{padding: '0.25rem 0.5rem', fontSize: '0.8rem'}}
                              onClick={() => {
                                fetchBatchDetail(b.batch_id);
                                setActiveTab('traceability');
                              }}
                            >
                              Truy xuất
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </section>

            {/* Right: Create Batch Form */}
            <aside style={{display: 'flex', flexDirection: 'column', gap: '1.5rem'}}>
              <section className="glass-card">
                <h2 className="card-title">
                  <PlusCircle size={20} color="var(--accent-primary)" /> Khởi tạo lô hàng mới
                </h2>
                <p style={{fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1.5rem'}}>
                  Tạo lô vaccine mới trên Blockchain. Việc này yêu cầu MetaMask để ký giao dịch.
                </p>
                <form onSubmit={handleCreateBatch}>
                  <div className="form-group">
                    <label className="form-label">Tên Vaccine</label>
                    <input 
                      type="text" 
                      className="form-input" 
                      placeholder="Ví dụ: Covid-19 AZ01" 
                      value={newBatchName}
                      onChange={(e) => setNewBatchName(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Nhà sản xuất</label>
                    <input 
                      type="text" 
                      className="form-input" 
                      placeholder="Ví dụ: AstraZeneca" 
                      value={newBatchManufacturer}
                      onChange={(e) => setNewBatchManufacturer(e.target.value)}
                    />
                  </div>
                  <button 
                    type="submit" 
                    className="btn-primary" 
                    disabled={loading || !currentAccount}
                  >
                    {loading ? 'Đang giao dịch...' : 'Tạo lô hàng'}
                  </button>
                  {!currentAccount && (
                    <p className="text-danger" style={{fontSize: '0.75rem', marginTop: '0.5rem', textAlign: 'center'}}>
                      *Vui lòng kết nối MetaMask để tạo lô hàng.
                    </p>
                  )}
                </form>
              </section>
            </aside>
          </>
        ) : (
          /* TRACEABILITY TAB */
          <>
            {/* Left: Traceability Details */}
            <section className="glass-card">
              <h2 className="card-title">
                <Search size={20} color="var(--accent-primary)" /> Tra cứu & Đối chiếu hành trình
              </h2>
              
              <div className="search-container">
                <input 
                  type="number" 
                  className="form-input search-input" 
                  placeholder="Nhập mã lô hàng (Ví dụ: 1)..." 
                  value={searchId}
                  onChange={(e) => setSearchId(e.target.value)}
                />
                <button 
                  className="btn-primary" 
                  style={{width: 'auto', padding: '0 1.5rem'}}
                  onClick={() => searchId && fetchBatchDetail(searchId)}
                  disabled={loading}
                >
                  Tìm kiếm
                </button>
              </div>

              {selectedBatchDetail ? (
                <div>
                  <div className="flex-between" style={{marginBottom: '1rem', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '0.75rem'}}>
                    <h3>Lô hàng: <span style={{color: 'var(--accent-primary)'}}>{selectedBatchDetail.metadata.name}</span></h3>
                    <span className={`badge ${getStatusClass(selectedBatchDetail.metadata.status)}`}>
                      {getStatusText(selectedBatchDetail.metadata.status)}
                    </span>
                  </div>

                  <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', fontSize: '0.9rem', marginBottom: '1.5rem'}}>
                    <div>
                      <p style={{color: 'var(--text-secondary)'}}>Mã lô hàng:</p>
                      <p><strong>#{selectedBatchDetail.metadata.batch_id}</strong></p>
                    </div>
                    <div>
                      <p style={{color: 'var(--text-secondary)'}}>Nhà sản xuất:</p>
                      <p>{selectedBatchDetail.metadata.manufacturer}</p>
                    </div>
                    <div>
                      <p style={{color: 'var(--text-secondary)'}}>Thời gian khởi tạo:</p>
                      <p className="flex-center gap-sm" style={{justifyContent: 'flex-start'}}>
                        <Calendar size={14} color="var(--accent-primary)" />
                        {selectedBatchDetail.metadata.creation_time ? formatDate(selectedBatchDetail.metadata.creation_time) : 'N/A'}
                      </p>
                    </div>
                    <div>
                      <p style={{color: 'var(--text-secondary)'}}>Số lần vi phạm nhiệt độ:</p>
                      <p className={selectedBatchDetail.metadata.excursion_count > 0 ? "text-danger font-bold" : "text-success"}>
                        {selectedBatchDetail.metadata.excursion_count} lần
                      </p>
                    </div>
                  </div>

                  {/* Temperature Excursions Warnings */}
                  {selectedBatchDetail.metadata.status === 'COMPROMISED' && (
                    <div className="indicator-card">
                      <AlertTriangle color="var(--danger)" size={24} />
                      <div>
                        <h4 className="text-danger" style={{fontWeight: 600}}>CẢNH BÁO: Vi phạm chuỗi lạnh</h4>
                        <p style={{fontSize: '0.8rem', color: 'var(--text-secondary)'}}>
                          Nhiệt độ bảo quản của lô hàng này đã từng vượt ra ngoài giới hạn cho phép (2°C - 6°C) trong quá trình vận chuyển.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Graph */}
                  <h4 style={{fontWeight: 500, margin: '1.5rem 0 0.5rem 0'}}>Đồ thị nhiệt độ bảo quản (Off-Chain Logs)</h4>
                  {renderSVGChart(selectedBatchDetail.logs)}

                  {/* Hash verification banner */}
                  {verificationResult && (
                    <div className={`verification-banner ${verificationResult.status === 'verified' ? 'success' : 'fail'}`}>
                      <div className="flex-between">
                        <span className="flex-center gap-sm" style={{fontWeight: 600}}>
                          <ShieldCheck color={verificationResult.status === 'verified' ? 'var(--success)' : 'var(--danger)'} />
                          {verificationResult.status === 'verified' ? 'XÁC THỰC THÀNH CÔNG' : 'CẢNH BÁO TOÀN VẸN'}
                        </span>
                        <span style={{fontSize: '0.75rem', textTransform: 'uppercase'}} className={verificationResult.status === 'verified' ? 'text-success' : 'text-danger'}>
                          {verificationResult.status}
                        </span>
                      </div>
                      <p style={{fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.25rem'}}>
                        {verificationResult.message}
                      </p>
                      <div style={{fontSize: '0.75rem', marginTop: '0.5rem', fontFamily: 'monospace', wordBreak: 'break-all'}}>
                        <p><strong>Mã hash tính từ SQLite logs:</strong> {verificationResult.computed_hash}</p>
                        <p><strong>Mã hash lưu trên Blockchain:</strong> {verificationResult.on_chain_hash || 'Chưa ghi nhận'}</p>
                      </div>
                    </div>
                  )}

                  {/* Sync status */}
                  {!selectedBatchDetail.metadata.sensor_hash && selectedBatchDetail.metadata.status === 'DELIVERED' && (
                    <div style={{textAlign: 'center', marginTop: '1.5rem'}}>
                      <button className="btn-outline" onClick={() => verifyIntegrity(selectedBatchId)}>
                        <ShieldCheck size={16} style={{marginRight: '6px'}} /> Kiểm tra tính toàn vẹn dữ liệu
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex-center" style={{flexDirection: 'column', height: '300px', color: 'var(--text-secondary)'}}>
                  <Search size={48} style={{opacity: 0.2, marginBottom: '1rem'}} />
                  <p>Vui lòng nhập mã lô hàng để truy xuất thông tin lịch sử chuỗi lạnh và đối chiếu mã hash blockchain.</p>
                </div>
              )}
            </section>

            {/* Right: Actions and Mock Node Control */}
            <aside style={{display: 'flex', flexDirection: 'column', gap: '1.5rem'}}>
              {selectedBatchDetail && (
                <>
                  {/* Action based on status */}
                  <section className="glass-card">
                    <h2 className="card-title">Thao tác lô hàng #{selectedBatchId}</h2>
                    
                    {selectedBatchDetail.metadata.status === 'CREATED' && (
                      <div>
                        <p style={{fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem'}}>
                          Chỉ định Carrier (Địa chỉ ví giao nhận) và Recipient để bắt đầu quá trình vận chuyển.
                        </p>
                        <div className="form-group">
                          <label className="form-label">Địa chỉ ví Carrier (Vận chuyển)</label>
                          <input 
                            type="text" 
                            className="form-input" 
                            placeholder="0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266" 
                            value={carrierAddress}
                            onChange={(e) => setCarrierAddress(e.target.value)}
                          />
                        </div>
                        <div className="form-group">
                          <label className="form-label">Địa chỉ ví Recipient (Nhận hàng)</label>
                          <input 
                            type="text" 
                            className="form-input" 
                            placeholder="0x70997970C51812dc3A010C7d01b50e0d17dc79C8" 
                            value={recipientAddress}
                            onChange={(e) => setRecipientAddress(e.target.value)}
                          />
                        </div>
                        <button 
                          className="btn-primary"
                          onClick={() => handleStartShipping(selectedBatchId)}
                          disabled={loading || !currentAccount}
                        >
                          Bắt đầu vận chuyển
                        </button>
                      </div>
                    )}

                    {(selectedBatchDetail.metadata.status === 'SHIPPING' || selectedBatchDetail.metadata.status === 'COMPROMISED') && (
                      <div>
                        <p style={{fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1.25rem'}}>
                          Người nhận (Recipient) xác nhận đã nhận hàng. Khi click, mã hash SHA-256 của toàn bộ dữ liệu cảm biến lưu off-chain sẽ được tính toán và lưu trực tiếp lên Blockchain để làm bằng chứng bất biến chống chỉnh sửa.
                        </p>
                        <button 
                          className="btn-primary"
                          onClick={() => handleDeliverBatch(selectedBatchId)}
                          disabled={loading || !currentAccount}
                        >
                          Xác nhận giao nhận (Deliver)
                        </button>
                        {currentAccount && currentAccount.toLowerCase() !== selectedBatchDetail.metadata.recipient?.toLowerCase() && (
                          <p className="text-warning" style={{fontSize: '0.75rem', marginTop: '0.5rem', textAlign: 'center'}}>
                            *Lưu ý: Chỉ tài khoản Recipient được chỉ định mới thực hiện được hành động này!
                          </p>
                        )}
                      </div>
                    )}

                    {selectedBatchDetail.metadata.status === 'DELIVERED' && (
                      <div className="flex-center" style={{flexDirection: 'column', padding: '1rem 0', color: 'var(--success)'}}>
                        <CheckCircle size={36} />
                        <p style={{fontWeight: 600, marginTop: '0.5rem'}}>Lô hàng đã hoàn thành</p>
                        <p style={{fontSize: '0.8rem', color: 'var(--text-secondary)', textAlign: 'center', marginTop: '0.25rem'}}>
                          Vòng đời lô hàng kết thúc. Dữ liệu cảm biến được bảo mật và đối chiếu bằng mật mã học trên blockchain.
                        </p>
                      </div>
                    )}
                  </section>

                  {/* Simulator Control */}
                  {(selectedBatchDetail.metadata.status === 'SHIPPING' || selectedBatchDetail.metadata.status === 'COMPROMISED') && (
                    <section className="glass-card">
                      <h2 className="card-title">
                        <Cpu size={20} color="var(--accent-secondary)" /> Giả lập cảm biến (FastAPI Sim)
                      </h2>
                      <p style={{fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem'}}>
                        Gửi dữ liệu giả lập tới backend. Giúp kiểm tra chức năng phát hiện cảnh báo vi phạm [2°C - 6°C] của Gateway.
                      </p>
                      <form onSubmit={handleSimulateLog}>
                        <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '1rem'}}>
                          <div className="form-group" style={{margin: 0}}>
                            <label className="form-label">Nhiệt độ (°C)</label>
                            <input 
                              type="number" 
                              step="0.1" 
                              className="form-input" 
                              value={simTemp}
                              onChange={(e) => setSimTemp(e.target.value)}
                            />
                          </div>
                          <div className="form-group" style={{margin: 0}}>
                            <label className="form-label">Độ ẩm (%)</label>
                            <input 
                              type="number" 
                              className="form-input" 
                              value={simHum}
                              onChange={(e) => setSimHum(e.target.value)}
                            />
                          </div>
                        </div>
                        <button type="submit" className="btn-primary" style={{background: 'linear-gradient(135deg, var(--accent-secondary), #d946ef)'}}>
                          Gửi dữ liệu cảm biến
                        </button>
                      </form>
                    </section>
                  )}
                </>
              )}
            </aside>
          </>
        )}
      </main>
    </div>
  );
}

export default App;
