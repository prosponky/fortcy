import fortcyLogo from "../assets/fortcy-logo.png";

export default function SplashScreen() {
  return <div className="splash">
    <div><img src={fortcyLogo} alt="Fortcy by Optimize Prime" draggable={false} /></div>
    <span>Beta</span>
    <small>Developed by <strong>Sponky</strong></small>
  </div>;
}
