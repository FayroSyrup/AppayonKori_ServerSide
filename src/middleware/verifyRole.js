const verifyRole = (role) => (req, res, next) =>
  req.user?.role === role
    ? next()
    : res.status(403).json({ message: "You do not have permission" });

export const verifyCustomer = verifyRole("customer");
export const verifyManager = verifyRole("manager");
export const verifyAdmin = verifyRole("admin");
