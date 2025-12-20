pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract YieldInsureFhe is ZamaEthereumConfig {
    
    // Structure to hold insurance policy data
    struct PolicyData {
        string policyId;                    
        euint32 encryptedRiskScore;        
        uint256 coverageAmount;            
        uint256 premium;                   
        string riskDetails;                
        address policyHolder;              
        uint256 creationTime;              
        uint32 decryptedRiskScore; 
        bool isClaimed; 
    }
    
    // Mapping to store insurance policies by policy ID
    mapping(string => PolicyData) public policies;
    
    // Array to store all policy IDs
    string[] public policyIds;
    
    // Events for policy creation and claim verification
    event PolicyCreated(string indexed policyId, address indexed policyHolder);
    event ClaimVerified(string indexed policyId, uint32 decryptedRiskScore);
    
    constructor() ZamaEthereumConfig() {
    }
    
    // Function to create a new insurance policy
    function createPolicy(
        string calldata policyId,
        externalEuint32 encryptedRiskScore,
        bytes calldata inputProof,
        uint256 coverageAmount,
        uint256 premium,
        string calldata riskDetails
    ) external {
        // Check if policy ID already exists
        require(bytes(policies[policyId].policyId).length == 0, "Policy already exists");
        
        // Validate encrypted input
        require(FHE.isInitialized(FHE.fromExternal(encryptedRiskScore, inputProof)), "Invalid encrypted input");
        
        // Create new policy
        policies[policyId] = PolicyData({
            policyId: policyId,
            encryptedRiskScore: FHE.fromExternal(encryptedRiskScore, inputProof),
            coverageAmount: coverageAmount,
            premium: premium,
            riskDetails: riskDetails,
            policyHolder: msg.sender,
            creationTime: block.timestamp,
            decryptedRiskScore: 0,
            isClaimed: false
        });
        
        // Allow this contract to access the encrypted data
        FHE.allowThis(policies[policyId].encryptedRiskScore);
        
        // Make the encrypted data publicly decryptable
        FHE.makePubliclyDecryptable(policies[policyId].encryptedRiskScore);
        
        // Add policy ID to the array
        policyIds.push(policyId);
        
        // Emit event for policy creation
        emit PolicyCreated(policyId, msg.sender);
    }
    
    // Function to verify a claim and decrypt the risk score
    function verifyClaim(
        string calldata policyId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        // Check if policy exists
        require(bytes(policies[policyId].policyId).length > 0, "Policy does not exist");
        // Check if claim has already been verified
        require(!policies[policyId].isClaimed, "Claim already verified");
        
        // Prepare ciphertexts for verification
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(policies[policyId].encryptedRiskScore);
        
        // Verify decryption proof
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        // Decode the decrypted value
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        // Update policy with decrypted risk score and claim status
        policies[policyId].decryptedRiskScore = decodedValue;
        policies[policyId].isClaimed = true;
        
        // Emit event for claim verification
        emit ClaimVerified(policyId, decodedValue);
    }
    
    // Function to get the encrypted risk score for a policy
    function getEncryptedRiskScore(string calldata policyId) external view returns (euint32) {
        require(bytes(policies[policyId].policyId).length > 0, "Policy does not exist");
        return policies[policyId].encryptedRiskScore;
    }
    
    // Function to get policy details
    function getPolicyDetails(string calldata policyId) external view returns (
        uint256 coverageAmount,
        uint256 premium,
        string memory riskDetails,
        address policyHolder,
        uint256 creationTime,
        bool isClaimed,
        uint32 decryptedRiskScore
    ) {
        require(bytes(policies[policyId].policyId).length > 0, "Policy does not exist");
        PolicyData storage policy = policies[policyId];
        
        return (
            policy.coverageAmount,
            policy.premium,
            policy.riskDetails,
            policy.policyHolder,
            policy.creationTime,
            policy.isClaimed,
            policy.decryptedRiskScore
        );
    }
    
    // Function to get all policy IDs
    function getAllPolicyIds() external view returns (string[] memory) {
        return policyIds;
    }
    
    // Function to check if the contract is available
    function isAvailable() public pure returns (bool) {
        return true;
    }
}