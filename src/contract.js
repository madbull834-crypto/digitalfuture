export const CONTRACT_ADDRESS = import.meta.env.VITE_CONTRACT_ADDRESS || "";
export const CONTRACT_ABI = [
  "function JOIN_PRICE() view returns (uint256)",
  "function paymentToken() view returns (address)",
  "function memberCount() view returns (uint256)",
  "function claimable(address) view returns (uint256)",
  "function getMember(address) view returns ((address sponsor,uint40 joinedAt,uint32 directs,uint8 highestPool,bool active))",
  "function join(address sponsor)",
  "function claim()",
  "function activatePool(uint8 poolId)",
  "event Joined(address indexed member,address indexed sponsor,uint256 indexed memberId)",
];
export const TOKEN_ABI = [
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function balanceOf(address) view returns (uint256)",
];
