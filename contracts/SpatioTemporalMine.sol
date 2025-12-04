// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract SpatioTemporalMine is SepoliaConfig {
    struct EncryptedLocation {
        euint32 encryptedLatitude;  // Encrypted latitude coordinate
        euint32 encryptedLongitude; // Encrypted longitude coordinate
        euint32 encryptedTimestamp; // Encrypted timestamp
    }
    
    struct PatternResult {
        string patternType;
        string locations;
        uint256 frequency;
    }

    uint256 public patternCount;
    mapping(uint256 => EncryptedLocation[]) public encryptedTrajectories;
    mapping(uint256 => PatternResult) public patternResults;
    mapping(string => euint32) private encryptedPatternCount;
    
    event TrajectorySubmitted(uint256 indexed id);
    event PatternRequested(uint256 indexed id);
    event PatternDiscovered(uint256 indexed id, string patternType);
    
    modifier onlyOwner(uint256 trajectoryId) {
        _;
    }
    
    function submitEncryptedTrajectory(
        euint32[] memory encryptedLatitudes,
        euint32[] memory encryptedLongitudes,
        euint32[] memory encryptedTimestamps
    ) public {
        require(encryptedLatitudes.length == encryptedLongitudes.length, "Invalid coordinates");
        require(encryptedLatitudes.length == encryptedTimestamps.length, "Invalid timestamps");
        
        patternCount += 1;
        uint256 newId = patternCount;
        
        for (uint i = 0; i < encryptedLatitudes.length; i++) {
            encryptedTrajectories[newId].push(EncryptedLocation({
                encryptedLatitude: encryptedLatitudes[i],
                encryptedLongitude: encryptedLongitudes[i],
                encryptedTimestamp: encryptedTimestamps[i]
            }));
        }
        
        emit TrajectorySubmitted(newId);
    }
    
    function requestPatternMining(uint256 trajectoryId) public onlyOwner(trajectoryId) {
        EncryptedLocation[] storage locations = encryptedTrajectories[trajectoryId];
        require(locations.length > 0, "No trajectory data");
        
        bytes32[] memory ciphertexts = new bytes32[](locations.length * 3);
        for (uint i = 0; i < locations.length; i++) {
            ciphertexts[i*3] = FHE.toBytes32(locations[i].encryptedLatitude);
            ciphertexts[i*3+1] = FHE.toBytes32(locations[i].encryptedLongitude);
            ciphertexts[i*3+2] = FHE.toBytes32(locations[i].encryptedTimestamp);
        }
        
        uint256 reqId = FHE.requestDecryption(ciphertexts, this.processPattern.selector);
        patternResults[reqId] = PatternResult({
            patternType: "",
            locations: "",
            frequency: 0
        });
        
        emit PatternRequested(trajectoryId);
    }
    
    function processPattern(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        FHE.checkSignatures(requestId, cleartexts, proof);
        
        (string memory patternType, string memory locations, uint256 frequency) = 
            abi.decode(cleartexts, (string, string, uint256));
        
        patternResults[requestId] = PatternResult({
            patternType: patternType,
            locations: locations,
            frequency: frequency
        });
        
        if (FHE.isInitialized(encryptedPatternCount[patternType]) == false) {
            encryptedPatternCount[patternType] = FHE.asEuint32(0);
        }
        
        encryptedPatternCount[patternType] = FHE.add(
            encryptedPatternCount[patternType], 
            FHE.asEuint32(1)
        );
        
        emit PatternDiscovered(requestId, patternType);
    }
    
    function getPatternResult(uint256 resultId) public view returns (
        string memory patternType,
        string memory locations,
        uint256 frequency
    ) {
        PatternResult storage r = patternResults[resultId];
        return (r.patternType, r.locations, r.frequency);
    }
    
    function getEncryptedPatternCount(string memory patternType) public view returns (euint32) {
        return encryptedPatternCount[patternType];
    }
    
    function requestPatternCountDecryption(string memory patternType) public {
        euint32 count = encryptedPatternCount[patternType];
        require(FHE.isInitialized(count), "Pattern type not found");
        
        bytes32[] memory ciphertexts = new bytes32[](1);
        ciphertexts[0] = FHE.toBytes32(count);
        
        FHE.requestDecryption(ciphertexts, this.decryptPatternCount.selector);
    }
    
    function decryptPatternCount(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        FHE.checkSignatures(requestId, cleartexts, proof);
        uint32 count = abi.decode(cleartexts, (uint32));
    }
}