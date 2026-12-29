import React from "react";
import Svg, { Circle, Path, Rect } from "react-native-svg";
type P = { color?: string; size?: number };
const S = ({ size = 22, children }: { size?: number; children: React.ReactNode }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">{children}</Svg>
);
const st = (c: string) => ({ stroke: c, strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const });
export const IconHome = ({ color = "#fff", size }: P) => <S size={size}><Path d="M3 10.5 12 3l9 7.5V21H3z" {...st(color)} /></S>;
export const IconUser = ({ color = "#fff", size }: P) => <S size={size}><Circle cx={9} cy={8} r={4} {...st(color)} /><Path d="M2 21c0-4 3-6 7-6s7 2 7 6" {...st(color)} /></S>;
export const IconPhone = ({ color = "#fff", size }: P) => <S size={size}><Path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" {...st(color)} /></S>;
export const IconBox = ({ color = "#fff", size }: P) => <S size={size}><Path d="M21 8 12 3 3 8v8l9 5 9-5z" {...st(color)} /><Path d="M3 8l9 5 9-5M12 13v8" {...st(color)} /></S>;
export const IconMenu = ({ color = "#fff", size }: P) => <S size={size}><Path d="M4 6h16M4 12h16M4 18h16" {...st(color)} /></S>;
export const IconDoc = ({ color = "#fff", size }: P) => <S size={size}><Path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" {...st(color)} /><Path d="M14 3v6h6M9 14h6M12 11v6" {...st(color)} /></S>;
export const IconSend = ({ color = "#fff", size }: P) => <S size={size}><Path d="m22 2-7 20-4-9-9-4z" {...st(color)} /><Path d="M22 2 11 13" {...st(color)} /></S>;
export const IconCheck = ({ color = "#fff", size }: P) => <S size={size}><Path d="M9 11l3 3L22 4" {...st(color)} /><Path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" {...st(color)} /></S>;
export const IconTeam = ({ color = "#fff", size }: P) => <S size={size}><Circle cx={9} cy={8} r={3.5} {...st(color)} /><Path d="M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5M16 4.5a3.5 3.5 0 0 1 0 7M22 20c0-2.6-1.6-4.3-4-5" {...st(color)} /></S>;
export const IconLock = ({ color = "#fff", size }: P) => <S size={size}><Rect x={4} y={11} width={16} height={10} rx={2} {...st(color)} /><Path d="M8 11V7a4 4 0 0 1 8 0v4" {...st(color)} /></S>;
export const IconBack = ({ color = "#fff", size }: P) => <S size={size}><Path d="m15 18-6-6 6-6" {...st(color)} /></S>;
export const IconChevron = ({ color = "#fff", size }: P) => <S size={size}><Path d="m9 18 6-6-6-6" {...st(color)} /></S>;
export const IconSearch = ({ color = "#fff", size }: P) => <S size={size}><Circle cx={11} cy={11} r={7} {...st(color)} /><Path d="m20 20-3.5-3.5" {...st(color)} /></S>;
export const IconChat = ({ color = "#fff", size }: P) => <S size={size}><Path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.3A8.5 8.5 0 1 1 21 11.5z" {...st(color)} /></S>;
export const IconBook = ({ color = "#fff", size }: P) => <S size={size}><Path d="M4 4h11a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3z" {...st(color)} /><Path d="M4 17a3 3 0 0 1 3-3h11M8 8h6" {...st(color)} /></S>;
export const IconPlus = ({ color = "#fff", size }: P) => <S size={size}><Path d="M12 5v14M5 12h14" {...st(color)} /></S>;
export const IconX = ({ color = "#fff", size }: P) => <S size={size}><Path d="M6 6l12 12M18 6 6 18" {...st(color)} /></S>;
export const IconScan = ({ color = "#fff", size }: P) => <S size={size}><Path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 9v6M10 9v6M13 9v6M16.5 9v6" {...st(color)} /></S>;
export const IconTag = ({ color = "#fff", size }: P) => <S size={size}><Path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" {...st(color)} /><Circle cx={7.5} cy={7.5} r={1.5} {...st(color)} /></S>;
export const IconCreate = ({ color = "#fff", size }: P) => <S size={size}><Circle cx={12} cy={12} r={9} {...st(color)} /><Path d="M12 8v8M8 12h8" {...st(color)} /></S>;
export const IconBill = ({ color = "#fff", size }: P) => <S size={size}><Path d="M5 3v18l2.3-1.5L9.7 21l2.3-1.5 2.3 1.5 2.4-1.5L19 21V3z" {...st(color)} /><Path d="M9 8h6M9 12h6" {...st(color)} /></S>;
export const IconTruck = ({ color = "#fff", size }: P) => <S size={size}><Path d="M14 17V5H2v12h3M9 17h6M14 9h4l4 4v4h-3" {...st(color)} /><Circle cx={7} cy={17.5} r={2} {...st(color)} /><Circle cx={17} cy={17.5} r={2} {...st(color)} /></S>;
