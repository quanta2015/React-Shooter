localStorage.removeItem("APP_USER");
localStorage.removeItem("AUTH_TOKEN");
const token = {
  get: () => sessionStorage.getItem("AUTH_TOKEN"),
  set: (value) => sessionStorage.setItem("AUTH_TOKEN", value),
  clear: () => sessionStorage.removeItem("AUTH_TOKEN")
};
export default token;
