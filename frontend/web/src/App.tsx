import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface InsurancePolicy {
  id: string;
  name: string;
  riskScore: number;
  coverageAmount: number;
  premium: number;
  timestamp: number;
  creator: string;
  publicValue1: number;
  publicValue2: number;
  isVerified: boolean;
  decryptedValue: number;
  encryptedValueHandle?: string;
  description: string;
}

interface InsuranceStats {
  totalPolicies: number;
  totalCoverage: number;
  avgRiskScore: number;
  verifiedPolicies: number;
  totalPremiums: number;
}

interface Step {
  id: number;
  title: string;
  description: string;
  icon: string;
}

interface Announcement {
  id: number;
  title: string;
  content: string;
  timestamp: number;
  priority: 'low' | 'medium' | 'high';
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [policies, setPolicies] = useState<InsurancePolicy[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingPolicy, setCreatingPolicy] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newPolicyData, setNewPolicyData] = useState({ 
    name: "", 
    riskScore: "", 
    coverageAmount: "", 
    premium: "" 
  });
  const [selectedPolicy, setSelectedPolicy] = useState<InsurancePolicy | null>(null);
  const [decryptedData, setDecryptedData] = useState<{ riskScore: number | null; coverageAmount: number | null }>({ riskScore: null, coverageAmount: null });
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [activeStep, setActiveStep] = useState(1);
  const [announcements, setAnnouncements] = useState<Announcement[]>([
    { id: 1, title: "System Upgrade", content: "FHE encryption protocol upgraded to v2.1", timestamp: Date.now()/1000, priority: 'medium' },
    { id: 2, title: "New Risk Model", content: "Enhanced FHE risk assessment model deployed", timestamp: Date.now()/1000 - 86400, priority: 'high' },
    { id: 3, title: "Maintenance", content: "Scheduled maintenance on Dec 20", timestamp: Date.now()/1000 - 172800, priority: 'low' }
  ]);

  const steps: Step[] = [
    { id: 1, title: "Encrypt Policy", description: "FHE-encrypt your farming data", icon: "🔐" },
    { id: 2, title: "Risk Assessment", description: "FHE risk model computes score", icon: "📊" },
    { id: 3, title: "Generate Coverage", description: "Privacy-preserving insurance", icon: "🛡️" },
    { id: 4, title: "Claims Processing", description: "Anonymous automated claims", icon: "⚡" }
  ];

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized || fhevmInitializing) return;
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadPolicies();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadPolicies = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setPolicies([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const policiesList: InsurancePolicy[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          policiesList.push({
            id: businessId,
            name: businessData.name,
            riskScore: Number(businessData.publicValue1) || 0,
            coverageAmount: Number(businessData.publicValue2) || 0,
            premium: Number(businessData.decryptedValue) || 0,
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0,
            description: businessData.description
          });
        } catch (e) {
          console.error('Error loading policy data:', e);
        }
      }
      
      setPolicies(policiesList);
    } catch (e) {
      console.error('Failed to load data:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setPolicies([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const calculateStats = (): InsuranceStats => {
    const totalPolicies = policies.length;
    const verifiedPolicies = policies.filter(p => p.isVerified).length;
    const totalCoverage = policies.reduce((sum, p) => sum + p.coverageAmount, 0);
    const avgRiskScore = policies.length > 0 
      ? policies.reduce((sum, p) => sum + p.riskScore, 0) / policies.length 
      : 0;
    const totalPremiums = policies.reduce((sum, p) => sum + p.premium, 0);

    return {
      totalPolicies,
      totalCoverage,
      avgRiskScore,
      verifiedPolicies,
      totalPremiums
    };
  };

  const createPolicy = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingPolicy(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating policy with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      
      const premiumValue = parseInt(newPolicyData.premium) || 0;
      const businessId = `policy-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, premiumValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newPolicyData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newPolicyData.riskScore) || 0,
        parseInt(newPolicyData.coverageAmount) || 0,
        "Insurance Policy"
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Confirming transaction..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Policy created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadPolicies();
      setShowCreateModal(false);
      setNewPolicyData({ name: "", riskScore: "", coverageAmount: "", premium: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Creation failed: " + (e.message || "Error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingPolicy(false); 
    }
  };

  const handleDecryptClick = async (policy: InsurancePolicy) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(policy.id);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data verified on-chain" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadPolicies();
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadPolicies();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const callIsAvailable = async () => {
    try {
      const contract = await getContractWithSigner();
      if (!contract) {
        setTransactionStatus({ visible: true, status: "error", message: "Contract not found" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
        return;
      }
      
      setTransactionStatus({ visible: true, status: "pending", message: "Checking availability..." });
      const isAvailable = await contract.isAvailable();
      
      if (isAvailable) {
        setTransactionStatus({ visible: true, status: "success", message: "Contract is available!" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (e) {
      setTransactionStatus({ visible: true, status: "error", message: "Check failed" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const handleSetData = async () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      return;
    }
    
    setShowCreateModal(true);
  };

  const handleGetData = async () => {
    await loadPolicies();
    setTransactionStatus({ visible: true, status: "success", message: "Data refreshed!" });
    setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
  };

  const renderStats = () => {
    const stats = calculateStats();
    
    return (
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon">📄</div>
          <div className="stat-content">
            <h3>Total Policies</h3>
            <div className="stat-value">{stats.totalPolicies}</div>
            <div className="stat-change">FHE Protected</div>
          </div>
        </div>
        
        <div className="stat-card">
          <div className="stat-icon">🛡️</div>
          <div className="stat-content">
            <h3>Total Coverage</h3>
            <div className="stat-value">${stats.totalCoverage.toLocaleString()}</div>
            <div className="stat-change">Fully Encrypted</div>
          </div>
        </div>
        
        <div className="stat-card">
          <div className="stat-icon">⚠️</div>
          <div className="stat-content">
            <h3>Avg Risk Score</h3>
            <div className="stat-value">{stats.avgRiskScore.toFixed(1)}</div>
            <div className="stat-change">FHE Computed</div>
          </div>
        </div>
        
        <div className="stat-card">
          <div className="stat-icon">✅</div>
          <div className="stat-content">
            <h3>Verified</h3>
            <div className="stat-value">{stats.verifiedPolicies}/{stats.totalPolicies}</div>
            <div className="stat-change">On-chain</div>
          </div>
        </div>
      </div>
    );
  };

  const renderStepWizard = () => {
    return (
      <div className="step-wizard">
        {steps.map(step => (
          <div 
            key={step.id} 
            className={`step ${activeStep >= step.id ? 'active' : ''} ${activeStep === step.id ? 'current' : ''}`}
            onClick={() => setActiveStep(step.id)}
          >
            <div className="step-icon">{step.icon}</div>
            <div className="step-info">
              <h4>{step.title}</h4>
              <p>{step.description}</p>
            </div>
            {activeStep > step.id && <div className="step-check">✓</div>}
          </div>
        ))}
      </div>
    );
  };

  const renderAnnouncements = () => {
    return (
      <div className="announcements-panel">
        <h3>System Announcements</h3>
        <div className="announcements-list">
          {announcements.map(ann => (
            <div key={ann.id} className={`announcement ${ann.priority}`}>
              <div className="announcement-header">
                <span className="announcement-title">{ann.title}</span>
                <span className="announcement-time">
                  {new Date(ann.timestamp * 1000).toLocaleDateString()}
                </span>
              </div>
              <div className="announcement-content">{ann.content}</div>
              <div className={`priority-badge ${ann.priority}`}>
                {ann.priority.toUpperCase()}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading YieldInsureFHE...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>YieldInsureFHE</h1>
          <p>Confidential Yield Farming Insurance Broker</p>
        </div>
        
        <div className="header-actions">
          <div className="action-buttons">
            <button onClick={handleSetData} className="header-btn neon-btn">
              + New Policy
            </button>
            <button onClick={handleGetData} className="header-btn neon-btn" disabled={isRefreshing}>
              {isRefreshing ? "Refreshing..." : "Refresh Data"}
            </button>
            <button onClick={callIsAvailable} className="header-btn neon-btn">
              Check Contract
            </button>
          </div>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      {showConnectPrompt && (
        <div className="modal-overlay">
          <div className="connect-prompt-modal">
            <div className="modal-header">
              <h2>Wallet Required</h2>
              <button onClick={() => setShowConnectPrompt(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="connect-icon">🔐</div>
              <h3>Connect Wallet Required</h3>
              <p>To perform FHE operations:</p>
              
              <div className="connect-steps">
                <div className="step">
                  <div className="step-number">1</div>
                  <div className="step-content">
                    <h4>Connect Wallet</h4>
                    <p>Connect using the top-right button</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">2</div>
                  <div className="step-content">
                    <h4>Initialize FHE</h4>
                    <p>FHEVM auto-initializes</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">3</div>
                  <div className="step-content">
                    <h4>Start Encrypting</h4>
                    <p>Create private insurance policies</p>
                  </div>
                </div>
              </div>
              
              <div className="wallet-connect-center">
                <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
              </div>
            </div>
          </div>
        </div>
      )}
      
      <div className="main-content">
        <div className="left-panel">
          {renderStats()}
          
          <div className="panel gradient-card">
            <h2>FHE Insurance Flow</h2>
            {renderStepWizard()}
            
            <div className="fhe-info-box">
              <div className="fhe-icon">🔐</div>
              <div className="fhe-info-content">
                <h3>FHE Protection</h3>
                <p>All policy data encrypted with Zama FHE. Risk scores computed on encrypted data. Only you can decrypt.</p>
              </div>
            </div>
          </div>
          
          {renderAnnouncements()}
        </div>
        
        <div className="right-panel">
          <div className="panel policies-panel">
            <div className="panel-header">
              <h2>Insurance Policies</h2>
              <div className="header-actions">
                <button 
                  onClick={handleSetData} 
                  className={`create-btn neon-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
                >
                  + New Policy
                </button>
              </div>
            </div>
            
            {!isConnected && (
              <div className="view-only-notice">
                <div className="notice-icon">👀</div>
                <div className="notice-content">
                  <h4>View Only Mode</h4>
                  <p>Connect wallet for FHE operations:</p>
                  <ul>
                    <li>• Create encrypted policies</li>
                    <li>• Decrypt private data</li>
                    <li>• Verify on-chain proofs</li>
                  </ul>
                </div>
              </div>
            )}
            
            <div className="policies-list">
              {policies.length === 0 ? (
                <div className="no-policies">
                  <p>No insurance policies found</p>
                  <button 
                    className={`create-btn neon-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                    onClick={handleSetData}
                  >
                    {!isConnected ? "Connect Wallet" : "Create First Policy"}
                  </button>
                </div>
              ) : policies.map((policy, index) => (
                <div 
                  className={`policy-item ${selectedPolicy?.id === policy.id ? "selected" : ""} ${policy.isVerified ? "verified" : ""}`} 
                  key={index}
                  onClick={() => setSelectedPolicy(policy)}
                >
                  <div className="policy-header">
                    <span className="policy-name">{policy.name}</span>
                    <span className="policy-id">{policy.id}</span>
                  </div>
                  <div className="policy-details">
                    <div className="detail">
                      <span>Risk Score:</span>
                      <strong>{policy.riskScore}</strong>
                    </div>
                    <div className="detail">
                      <span>Coverage:</span>
                      <strong>${policy.coverageAmount.toLocaleString()}</strong>
                    </div>
                    <div className="detail">
                      <span>Premium:</span>
                      <strong>{policy.isVerified ? `$${policy.decryptedValue}` : "🔒 FHE Encrypted"}</strong>
                    </div>
                  </div>
                  <div className="policy-footer">
                    <span>Creator: {policy.creator.substring(0, 6)}...{policy.creator.substring(38)}</span>
                    <span className={`status ${policy.isVerified ? 'verified' : 'pending'}`}>
                      {policy.isVerified ? "✅ Verified" : "🔓 Ready to Verify"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <CreatePolicyModal 
          onSubmit={createPolicy} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingPolicy} 
          policyData={newPolicyData} 
          setPolicyData={setNewPolicyData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedPolicy && (
        <PolicyDetailModal 
          policy={selectedPolicy} 
          onClose={() => { 
            setSelectedPolicy(null); 
            setDecryptedData({ riskScore: null, coverageAmount: null }); 
          }} 
          decryptedData={decryptedData} 
          setDecryptedData={setDecryptedData} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedPolicy)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const CreatePolicyModal: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  policyData: any;
  setPolicyData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, policyData, setPolicyData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    if (name === 'premium') {
      const intValue = value.replace(/[^\d]/g, '');
      setPolicyData({ ...policyData, [name]: intValue });
    } else {
      setPolicyData({ ...policyData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-modal">
        <div className="modal-header">
          <h2>New Insurance Policy</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE Encryption</strong>
            <p>Premium data encrypted with Zama FHE (Integer only)</p>
          </div>
          
          <div className="form-group">
            <label>Policy Name *</label>
            <input 
              type="text" 
              name="name" 
              value={policyData.name} 
              onChange={handleChange} 
              placeholder="Enter policy name..." 
            />
          </div>
          
          <div className="form-group">
            <label>Risk Score (1-100) *</label>
            <input 
              type="number" 
              min="1" 
              max="100" 
              name="riskScore" 
              value={policyData.riskScore} 
              onChange={handleChange} 
              placeholder="Enter risk score..." 
            />
            <div className="data-type-label">Public Data</div>
          </div>
          
          <div className="form-group">
            <label>Coverage Amount *</label>
            <input 
              type="number" 
              name="coverageAmount" 
              value={policyData.coverageAmount} 
              onChange={handleChange} 
              placeholder="Enter coverage..." 
            />
            <div className="data-type-label">Public Data</div>
          </div>
          
          <div className="form-group">
            <label>Premium (Integer only) *</label>
            <input 
              type="number" 
              name="premium" 
              value={policyData.premium} 
              onChange={handleChange} 
              placeholder="Enter premium..." 
              step="1"
              min="0"
            />
            <div className="data-type-label">FHE Encrypted Integer</div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !policyData.name || !policyData.riskScore || !policyData.coverageAmount || !policyData.premium} 
            className="submit-btn neon-btn"
          >
            {creating || isEncrypting ? "Encrypting and Creating..." : "Create Policy"}
          </button>
        </div>
      </div>
    </div>
  );
};

const PolicyDetailModal: React.FC<{
  policy: InsurancePolicy;
  onClose: () => void;
  decryptedData: { riskScore: number | null; coverageAmount: number | null };
  setDecryptedData: (value: { riskScore: number | null; coverageAmount: number | null }) => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ policy, onClose, decryptedData, setDecryptedData, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const handleDecrypt = async () => {
    if (!isConnected) return;
    if (!isFhevmInitialized) return;
    if (decryptedData.riskScore !== null) { 
      setDecryptedData({ riskScore: null, coverageAmount: null }); 
      return; 
    }
    
    const decrypted = await decryptData();
    if (decrypted !== null) {
      setDecryptedData({ riskScore: decrypted, coverageAmount: decrypted });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="detail-modal">
        <div className="modal-header">
          <h2>Policy Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="policy-info">
            <div className="info-row">
              <span>Policy Name:</span>
              <strong>{policy.name}</strong>
            </div>
            <div className="info-row">
              <span>Policy ID:</span>
              <strong>{policy.id}</strong>
            </div>
            <div className="info-row">
              <span>Creator:</span>
              <strong>{policy.creator.substring(0, 6)}...{policy.creator.substring(38)}</strong>
            </div>
            <div className="info-row">
              <span>Created:</span>
              <strong>{new Date(policy.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-row">
              <span>Risk Score:</span>
              <strong>{policy.riskScore}/100</strong>
            </div>
            <div className="info-row">
              <span>Coverage Amount:</span>
              <strong>${policy.coverageAmount.toLocaleString()}</strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Premium Data</h3>
            
            <div className="data-row">
              <div className="data-label">Premium Value:</div>
              <div className="data-value">
                {policy.isVerified && policy.decryptedValue ? 
                  `$${policy.decryptedValue} (On-chain Verified)` : 
                  decryptedData.riskScore !== null ? 
                  `$${decryptedData.riskScore} (Decrypted)` : 
                  "🔒 FHE Encrypted Integer"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Connect wallet to decrypt"
                >
                  🔐 Connect to Decrypt
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="decrypt-btn disabled"
                  title="FHEVM initializing..."
                >
                  ⏳ Initializing...
                </button>
              ) : (
                <button 
                  className={`decrypt-btn neon-btn ${(policy.isVerified || decryptedData.riskScore !== null) ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? (
                    "🔓 Verifying..."
                  ) : policy.isVerified ? (
                    "✅ Verified"
                  ) : decryptedData.riskScore !== null ? (
                    "🔄 Re-verify"
                  ) : (
                    "🔓 Verify Decryption"
                  )}
                </button>
              )}
            </div>
            
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE Decryption Process</strong>
                <p>Premium data encrypted on-chain. Verify decryption with FHE.checkSignatures.</p>
                {!isConnected && (
                  <p className="fhe-warning">Connect wallet for decryption</p>
                )}
              </div>
            </div>
          </div>
          
          {(policy.isVerified || decryptedData.riskScore !== null) && (
            <div className="analysis-section">
              <h3>Policy Analysis</h3>
              <div className="analysis-grid">
                <div className="analysis-item">
                  <span>Premium Status</span>
                  <strong>
                    {policy.isVerified ? 
                      "✅ On-chain Verified" : 
                      "🔓 Locally Decrypted"
                    }
                  </strong>
                </div>
                <div className="analysis-item">
                  <span>Risk Level</span>
                  <strong>
                    {policy.riskScore < 30 ? "Low" : 
                     policy.riskScore < 70 ? "Medium" : "High"}
                  </strong>
                </div>
                <div className="analysis-item">
                  <span>Coverage Ratio</span>
                  <strong>
                    {policy.coverageAmount / (policy.decryptedValue || 1) > 100 ? "Excellent" : "Good"}
                  </strong>
                </div>
                <div className="analysis-item">
                  <span>Verification</span>
                  <strong>
                    {policy.isVerified ? "On-chain" : "Local"}
                  </strong>
                </div>
              </div>
            </div>
          )}
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!policy.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="verify-btn neon-btn"
            >
              {isDecrypting ? "Verifying..." : "Verify on-chain"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;