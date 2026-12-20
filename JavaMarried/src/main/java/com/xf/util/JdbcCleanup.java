package com.xf.util;

import com.mysql.cj.jdbc.AbandonedConnectionCleanupThread;
import jakarta.servlet.ServletContextEvent;
import jakarta.servlet.ServletContextListener;
import java.sql.DriverManager;
import java.sql.SQLException;

/** 独立 WAR 卸载时释放自身驱动和后台线程，不影响容器或其他应用共享的驱动。 */
public class JdbcCleanup implements ServletContextListener {
    @Override
    public void contextDestroyed(ServletContextEvent event) {
        ClassLoader owner = event.getServletContext().getClassLoader();
        if (getClass().getClassLoader() != owner) return;
        for (var driver : DriverManager.drivers().toList()) {
            if (driver.getClass().getClassLoader() != owner) continue;
            if (driver instanceof com.mysql.cj.jdbc.Driver) {
                AbandonedConnectionCleanupThread.checkedShutdown();
            }
            try {
                DriverManager.deregisterDriver(driver);
            } catch (SQLException e) {
                event.getServletContext().log("卸载数据库驱动失败", e);
            }
        }
    }
}
