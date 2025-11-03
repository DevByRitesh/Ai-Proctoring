#!/usr/bin/env python3
"""
Setup script for face recognition improvements
"""

import subprocess
import sys
import os

def install_package(package):
    """Install a Python package using pip"""
    try:
        subprocess.check_call([sys.executable, "-m", "pip", "install", package])
        print(f"✓ Successfully installed {package}")
        return True
    except subprocess.CalledProcessError:
        print(f"✗ Failed to install {package}")
        return False

def main():
    """Main setup function"""
    print("Setting up Face Recognition Improvements")
    print("=======================================")
    
    # Required packages for improved accuracy
    packages = [
        "scikit-image==0.21.0",  # For HOG features
        "opencv-contrib-python",  # Enhanced OpenCV
    ]
    
    print("Installing required packages...")
    
    success_count = 0
    for package in packages:
        if install_package(package):
            success_count += 1
    
    print(f"\nInstallation complete: {success_count}/{len(packages)} packages installed successfully")
    
    if success_count == len(packages):
        print("\n✓ All packages installed successfully!")
        print("\nNext steps:")
        print("1. Run 'python test_face_accuracy.py' to test current accuracy")
        print("2. Retrain your model with the improved settings")
        print("3. Capture new face samples with better quality")
        print("4. Adjust security level based on your requirements")
    else:
        print("\n⚠ Some packages failed to install. Please install them manually:")
        for package in packages:
            print(f"  pip install {package}")

if __name__ == "__main__":
    main()